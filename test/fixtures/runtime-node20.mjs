// Preload (`node --import`): the process says it runs Node 20.11.0. The two properties are not writable but are configurable,
// so a plain assignment throws and defineProperty works. The shim of the package reads process.versions.node, process.version is
// changed with it so that nothing in the run contradicts it.
Object.defineProperty(process.versions, 'node', { value: '20.11.0', configurable: true });
Object.defineProperty(process, 'version', { value: 'v20.11.0', configurable: true });
