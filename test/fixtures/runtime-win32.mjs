// Preload (`node --import`): the process says it runs on Windows (process.platform is configurable, not writable).
Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
