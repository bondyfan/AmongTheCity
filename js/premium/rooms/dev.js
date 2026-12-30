// Disabled until the same local game + account origins as billing are set.
export const privateRoomsDev = {
  name: 'atc-private-rooms',
  apply: 'serve',
  async configureServer(server) {
    if (!server.httpServer || !process.env.ATC_PREMIUM_ORIGIN || !process.env.ATC_PREMIUM_ACCOUNTS) return;
    try {
      const { premiumDevEnv } = await server.ssrLoadModule('/js/premium/billing/dev.js');
      const { attachRooms } = await server.ssrLoadModule('/js/premium/rooms/server/socket.js');
      const dispose = attachRooms(server.httpServer, premiumDevEnv(), server.config.root);
      if (dispose) server.watcher.once('close', dispose);
    } catch {
      server.config.logger.warn('[rooms] Světy se nespustily. Zkontroluj místní účet a závislosti server-city.');
    }
  },
};
