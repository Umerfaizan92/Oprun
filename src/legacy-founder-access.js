// AUD-01 / AUD-06: explicit legacy platform operation inventory.
// No historical business administration routes are included.

const rules = Object.freeze({
  GET: [
    /^\/subscribers$/,
    /^\/subscription-plans$/,
    /^\/subscribers\/[A-Za-z0-9_-]+\/profile$/,
    /^\/subscribers\/[A-Za-z0-9_-]+\/followups$/,
    /^\/addons$/,
    /^\/attention$/,
    /^\/invoices$/,
    /^\/platform-pay$/,
    /^\/channel-connections$/,
    /^\/integration-readiness$/,
    /^\/search-visibility$/,
    /^\/ai-quality\/runs$/
  ],
  POST: [
    /^\/subscribers\/[A-Za-z0-9_-]+\/followups$/,
    /^\/followups\/[A-Za-z0-9_-]+\/discard$/
  ],
  PATCH: [
    /^\/followups\/[A-Za-z0-9_-]+$/
  ]
});

export function legacyFounderOperationAllowed(method, pathname) {
  if (typeof method !== 'string' || typeof pathname !== 'string') return false;
  if (!Object.hasOwn(rules, method)) return false;
  return rules[method].some(rule => rule.test(pathname));
}

export function requireLegacyFounder(platformIdentity) {
  return function legacyFounderGuard(req, res, next) {
    if (!platformIdentity.isIndividualFounder(req)) {
      platformIdentity.log(
        req.platform?.id || null,
        'legacy.access_denied',
        'founder',
        req.method
      );
      return res.status(403).json({
        ok: false,
        error: 'An individual Founder session is required.'
      });
    }
    platformIdentity.log(
      req.platform.id,
      'legacy.access_authorized',
      'founder',
      req.method + ' ' + req.path
    );
    next();
  };
}

export function createLegacyRouteRegistry(requireAdmin) {
  const routes = [];

  function capture(method, path, handlers) {
    if (typeof path !== 'string') return;
    if (!path.startsWith('/api/admin/')) return;
    if (handlers[0] !== requireAdmin) return;
    routes.push({
      method,
      path: path.slice('/api/admin'.length),
      handlers: handlers.slice(1)
    });
  }

  function install(app, platformIdentity) {
    const guard = requireLegacyFounder(platformIdentity);
    for (const route of routes) {
      const method = route.method.toUpperCase();
      app[route.method](
        '/api/operator/legacy' + route.path,
        (req, res, next) => {
          const path = req.path.slice('/api/operator/legacy'.length);
          if (!legacyFounderOperationAllowed(method, path) ||
              req.method !== method) {
            return res.status(404).json({
              ok: false,
              error: 'Legacy operation unavailable.'
            });
          }
          next();
        },
        platformIdentity.identity,
        guard,
        ...route.handlers.map(handler => (req, res, next) => {
         return Promise.resolve()
           .then(() => handler(req, res, next))
           .catch(next);
       })
      );
    }
  }

  return { capture, install };
}

export function registerLegacyRoute(registry, app, method, path, ...handlers) {
  registry.capture(method, path, handlers);
  return app[method](path, ...handlers);
}
