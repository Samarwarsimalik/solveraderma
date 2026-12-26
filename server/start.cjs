import('./index.js').catch((error) => {
    console.error('Server startup failed:', error);
    process.exit(1);
});
