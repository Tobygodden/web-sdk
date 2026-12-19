// @ts-ignore
import baseConfig from 'config-vite';

const config = baseConfig();

config.plugins?.push({
	name: 'no-store-dev-cache',
	configureServer(server) {
		server.middlewares.use((req, res, next) => {
			res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
			res.setHeader('Pragma', 'no-cache');
			res.setHeader('Expires', '0');
			next();
		});
	},
});

export default config;
