/*
 * Minimal runtime polyfills for the classroom browser floor (Chromium ~86).
 *
 * `vite.config.ts` lowers *syntax* for the client bundle, but it cannot invent
 * runtime APIs that old kernels simply lack. react-router / framer-motion /
 * the AI SDK call these on render or navigation paths, and a TypeError thrown
 * from an effect unmounts the whole client-rendered tree (blank page).
 *
 * Every polyfill is installed only when the API is missing, so modern browsers
 * pay nothing. Keep this list to APIs that actually appear in the bundle.
 *
 * `crypto.randomUUID` is special: besides old kernels, it is also unavailable
 * on insecure origins (plain http://<lan-ip>), which is exactly how student
 * machines reach the teacher machine. The chat/terminal/plugin stores call it
 * unguarded, so without this fallback those features throw there.
 *
 * Installed through an explicit `installLegacyApiPolyfills()` call at the top
 * of entry.client.tsx (not a bare side-effect import): rolldown does not route
 * side-effect-only imports through `manualChunks`, so the module ended up in
 * the lazily loaded workbench chunk - after react-router's first render pass.
 */

type AnyPrototype = any;

let installed = false;

/**
 * Installs the polyfills (idempotent). Must run before `hydrateRoot()`.
 */
export function installLegacyApiPolyfills(): void {
  if (installed) {
    return;
  }

  installed = true;

  // Object.hasOwn (Chrome 93)
  if (typeof (Object as any).hasOwn !== 'function') {
    (Object as any).hasOwn = function hasOwn(object: unknown, key: PropertyKey): boolean {
      return Object.prototype.hasOwnProperty.call(Object(object), key);
    };
  }

  // Array.prototype.at / String.prototype.at / %TypedArray%.prototype.at (Chrome 92)
  if (typeof Array.prototype.at !== 'function') {
    define(Array.prototype, 'at', function at(this: unknown[], index: number) {
      const length = this.length;
      const i = relativeIndex(length, index);

      return i < 0 || i >= length ? undefined : this[i];
    });
  }

  if (typeof String.prototype.at !== 'function') {
    define(String.prototype, 'at', function at(this: string, index: number) {
      const length = this.length;
      const i = relativeIndex(length, index);

      return i < 0 || i >= length ? undefined : this.charAt(i);
    });
  }

  if (typeof Uint8Array !== 'undefined' && typeof (Uint8Array.prototype as any).at !== 'function') {
    const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);

    define(typedArrayPrototype, 'at', function at(this: AnyPrototype, index: number) {
      const length = this.length;
      const i = relativeIndex(length, index);

      return i < 0 || i >= length ? undefined : this[i];
    });
  }

  // Array.prototype.findLast / findLastIndex (Chrome 97)
  if (typeof Array.prototype.findLast !== 'function') {
    define(Array.prototype, 'findLast', function findLast<
      T,
    >(this: T[], predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: unknown) {
      for (let i = this.length - 1; i >= 0; i--) {
        if (predicate.call(thisArg, this[i], i, this)) {
          return this[i];
        }
      }

      return undefined;
    });
  }

  if (typeof Array.prototype.findLastIndex !== 'function') {
    define(Array.prototype, 'findLastIndex', function findLastIndex<
      T,
    >(this: T[], predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: unknown) {
      for (let i = this.length - 1; i >= 0; i--) {
        if (predicate.call(thisArg, this[i], i, this)) {
          return i;
        }
      }

      return -1;
    });
  }

  // Array.prototype.toSorted / toReversed / with (Chrome 110)
  if (typeof (Array.prototype as any).toSorted !== 'function') {
    define(
      Array.prototype,
      'toSorted',
      function toSorted(this: unknown[], compareFn?: (a: unknown, b: unknown) => number) {
        const copy = Array.prototype.slice.call(this);
        return compareFn ? copy.sort(compareFn) : copy.sort();
      },
    );
  }

  if (typeof (Array.prototype as any).toReversed !== 'function') {
    define(Array.prototype, 'toReversed', function toReversed(this: unknown[]) {
      return Array.prototype.slice.call(this).reverse();
    });
  }

  if (typeof (Array.prototype as any).with !== 'function') {
    define(Array.prototype, 'with', function withValue(this: unknown[], index: number, value: unknown) {
      const length = this.length;
      const i = relativeIndex(length, index);

      if (i < 0 || i >= length) {
        throw new RangeError(`Invalid index : ${index}`);
      }

      const copy = Array.prototype.slice.call(this);
      copy[i] = value;

      return copy;
    });
  }

  /*
   * structuredClone (Chrome 98). Not every cloneable type is covered; the goal is
   * to keep plain data structures (what the bundle actually clones) working.
   */
  if (typeof globalThis.structuredClone !== 'function') {
    (globalThis as any).structuredClone = function structuredClone<T>(value: T): T {
      return clone(value, new WeakMap());
    };
  }

  // URL.canParse (Chrome 120)
  if (typeof (URL as any).canParse !== 'function') {
    (URL as any).canParse = function canParse(url: string, base?: string): boolean {
      try {
        new URL(url, base);
        return true;
      } catch {
        return false;
      }
    };
  }

  // Promise.withResolvers (Chrome 119)
  if (typeof (Promise as any).withResolvers !== 'function') {
    (Promise as any).withResolvers = function withResolvers<T>(): PromiseWithResolvers<T> {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;

      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });

      return { promise, resolve, reject };
    };
  }

  // AbortSignal.timeout (Chrome 103)
  if (typeof (AbortSignal as any).timeout !== 'function') {
    (AbortSignal as any).timeout = function timeout(ms: number): AbortSignal {
      const controller = new AbortController();

      setTimeout(() => {
        const timeoutError = typeof DOMException === 'function' ? DOMException : Error;
        controller.abort(new timeoutError('The operation was aborted due to timeout', 'TimeoutError'));
      }, ms);

      return controller.signal;
    };
  }

  // crypto.randomUUID (Chrome 92, secure contexts only)
  if (typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID !== 'function') {
    (crypto as any).randomUUID = function randomUUID(): `${string}-${string}-${string}-${string}-${string}` {
      const bytes = new Uint8Array(16);

      if (typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < 16; i++) {
          bytes[i] = Math.floor(Math.random() * 256);
        }
      }

      // RFC 4122 version 4 + variant bits
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;

      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };
  }
}

function define(target: AnyPrototype, name: string, value: (...args: any[]) => unknown) {
  Object.defineProperty(target, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: false,
  });
}

function toIntegerOrInfinity(value: unknown): number {
  const n = Number(value);

  if (Number.isNaN(n)) {
    return 0;
  }

  if (n === 0 || !Number.isFinite(n)) {
    return n;
  }

  return Math.trunc(n);
}

function relativeIndex(length: number, index: number): number {
  const i = toIntegerOrInfinity(index);
  return i < 0 ? length + i : i;
}

function clone<T>(value: T, seen: WeakMap<object, unknown>): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  const cached = seen.get(value as object);

  if (cached) {
    return cached as T;
  }

  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }

  if (value instanceof RegExp) {
    return new RegExp(value.source, value.flags) as unknown as T;
  }

  if (value instanceof ArrayBuffer) {
    return value.slice(0) as unknown as T;
  }

  if (ArrayBuffer.isView(value)) {
    return cloneTypedArray(value) as unknown as T;
  }

  let result: unknown;

  if (Array.isArray(value)) {
    result = [];
  } else if (value instanceof Map) {
    result = new Map();
  } else if (value instanceof Set) {
    result = new Set();
  } else if (value instanceof Error) {
    result = new Error(value.message);
    (result as Error).name = value.name;
    (result as Error).stack = value.stack;
  } else {
    result = {};
  }

  seen.set(value as object, result);

  if (result instanceof Map && value instanceof Map) {
    for (const [key, item] of value) {
      result.set(clone(key, seen), clone(item, seen));
    }
  } else if (result instanceof Set && value instanceof Set) {
    for (const item of value) {
      result.add(clone(item, seen));
    }
  } else if (Array.isArray(result)) {
    for (let i = 0; i < (value as unknown[]).length; i++) {
      result[i] = clone((value as unknown[])[i], seen);
    }
  } else {
    for (const key of Object.keys(value)) {
      (result as Record<string, unknown>)[key] = clone((value as Record<string, unknown>)[key], seen);
    }
  }

  return result as T;
}

function cloneTypedArray(view: ArrayBufferView): ArrayBufferView {
  const ctor = view.constructor as new (buffer: ArrayBuffer, byteOffset: number, length?: number) => ArrayBufferView;

  // `view.buffer` is typed `ArrayBuffer | SharedArrayBuffer`; a clone is always a fresh ArrayBuffer
  const buffer = view.buffer.slice(0) as ArrayBuffer;

  if (view instanceof DataView) {
    return new ctor(buffer, view.byteOffset, view.byteLength);
  }

  return new ctor(buffer, view.byteOffset, (view as unknown as { length: number }).length);
}
