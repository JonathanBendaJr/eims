// Promise.withResolvers was introduced in Node.js 22 / Chrome 119.
// mssql v12 (tedious v19) calls it internally. This polyfill makes it
// available on older Node.js runtimes (v18, v20) without upgrading.
if (typeof (Promise as any).withResolvers === 'undefined') {
  (Promise as any).withResolvers = function withResolvers<T = unknown>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
