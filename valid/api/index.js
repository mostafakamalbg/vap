import auth from '../api-handlers/auth.js';
import backup from '../api-handlers/backup.js';
import combinedReports from '../api-handlers/combined-reports.js';
import damageReturns from '../api-handlers/damage-returns.js';
import dealers from '../api-handlers/dealers.js';
import invoices from '../api-handlers/invoices.js';
import invoiceNumber from '../api-handlers/invoice-number.js';
import officers from '../api-handlers/officers.js';
import orders from '../api-handlers/orders.js';
import payments from '../api-handlers/payments.js';
import products from '../api-handlers/products.js';
import records from '../api-handlers/records.js';
import stockIn from '../api-handlers/stock-in.js';
import users from '../api-handlers/users.js';
import dashboardReports from '../api-handlers/dashboard-reports.js';
import reports from '../api-handlers/reports.js';
import salesOfficers from '../api-handlers/sales-officers.js';
import dealerTargets from '../api-handlers/dealer-targets.js';
import approvals from '../api-handlers/approvals.js';
import publicDashboard from '../api-handlers/public-dashboard.js';
import farmerOpinions from '../api-handlers/farmer-opinions.js';
import dealerLedger from '../api-handlers/dealer-ledger.js';
import presence from '../api-handlers/presence.js';
import officerPayments from '../api-handlers/officer-payments.js';
import cashDashboard from '../api-handlers/cash-dashboard.js';
import sessions from '../api-handlers/sessions.js';
import companySettings from '../api-handlers/company-settings.js';
import dbConnect, { MongoConnectionError } from '../lib/mongodb.js';
import { getSessionUser } from '../lib/auth.js';
import { runWithCompanyId, VALID_COMPANY_ID } from '../lib/companyContext.js';
import domains from '../api-handlers/domains.js';
import { getRequestHost, isMainAppHost, resolveDomain } from '../lib/domains.js';
import portalCompanies from '../api-handlers/portal-companies.js';
import manifest from '../api-handlers/manifest.js';
import fosolSurokkha from '../api-handlers/fosol-surokkha.js';
import { Company } from '../lib/models.js';
import { resolveCompanyTenantDatabase } from '../lib/tenantResolver.js';

const handlers = {
  backup,
  'combined-reports': combinedReports,
  'damage-returns': damageReturns,
  dealers,
  invoices,
  'invoice-number': invoiceNumber,
  officers,
  orders,
  payments,
  products,
  records,
  'stock-in': stockIn,
  users,
  'dashboard-reports': dashboardReports,
  reports,
  'sales-officers': salesOfficers,
  'dealer-targets': dealerTargets,
  approvals,
  'public-dashboard': publicDashboard,
  'farmer-opinions': farmerOpinions,
  'dealer-ledger': dealerLedger,
  presence,
  'officer-payments': officerPayments,
  'cash-dashboard': cashDashboard,
  sessions,
  'company-settings': companySettings,
  'portal-companies': portalCompanies,
  manifest,
  domains
};

export function getApiErrorResponse(error) {
  const statusCode = Number(error?.statusCode);
  if ([400, 401, 403, 404, 409, 422].includes(statusCode)) {
    return {
      statusCode,
      message: error?.message || 'The request could not be completed.'
    };
  }

  if (error instanceof MongoConnectionError
    || ['MongoServerSelectionError', 'MongoNetworkError'].includes(error?.name)) {
    return { statusCode: 503, message: 'Database is temporarily unavailable.' };
  }
  if (['CastError', 'ValidationError'].includes(error?.name)) {
    return { statusCode: 400, message: 'Request data is invalid.' };
  }
  if (['MongoNetworkTimeoutError', 'MongoOperationTimeoutError', 'ETIMEDOUT'].includes(error?.name)
    || error?.code === 'ETIMEDOUT') {
    return { statusCode: 504, message: 'The request timed out. Please try again.' };
  }
  return { statusCode: 500, message: 'A server error occurred.' };
}

export function getSafeMongoLogDetails(error) {
  const errmsg = String(error?.errmsg || '').replace(
    /mongodb(?:\+srv)?:\/\/[^\s"'`,]+/gi,
    '[redacted MongoDB URI]'
  ).replace(
    /([?&](?:authSource|user|username|password|pwd)=)[^&\s"'`,]+/gi,
    '$1[redacted]'
  );
  return {
    code: error?.code || '',
    codeName: String(error?.codeName || ''),
    errmsg
  };
}

export function isAuthRouteAvailableOnHost(authRoute, isPlatformHost) {
  const isPlatformAuthRoute = ['portal-login', 'portal-me'].includes(authRoute);
  return isPlatformHost
    ? isPlatformAuthRoute || authRoute === 'me'
    : !isPlatformAuthRoute;
}

function requestPath(value) {
  if (typeof value !== 'string' || !value) return '';
  const absolutePath = value.match(/^https?:\/\/[^/]+([^?#]*)/i);
  const valuePath = absolutePath ? absolutePath[1] || '/' : value;
  const path = valuePath.startsWith('/')
    ? valuePath.split(/[?#]/, 1)[0]
    : `/api/${valuePath.split(/[?#]/, 1)[0]}`;
  return path.startsWith('/api/') ? path : '';
}

export default async function handler(req, res) {
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400 && res.statusCode <= 599) {
      const errorBody = body && typeof body === 'object' && !Array.isArray(body)
        ? body
        : {};
      return json({
        ...errorBody,
        success: false,
        message: errorBody.message || errorBody.error || 'Request failed.'
      });
    }
    return json(body);
  };

  const forwardedPath = req.query?.__path;
  const candidates = [
    Array.isArray(forwardedPath) ? forwardedPath[0] : forwardedPath,
    req.headers?.['x-original-url'],
    req.headers?.['x-forwarded-uri'],
    req.headers?.['x-invoke-path'],
    req.url
  ];
  const path = candidates.map(requestPath).find((candidate) => (
    candidate && candidate !== '/api/index.js' && candidate !== '/api/index'
  ));
  const route = path?.slice('/api/'.length).replace(/\/+$/, '') || '';

  if (route === 'fosol-surokkha' || route.startsWith('fosol-surokkha/')) {
    req.query = {
      ...(req.query || {}),
      __path: route.slice('fosol-surokkha'.length).replace(/^\/+/, '')
    };
    return await fosolSurokkha(req, res);
  }
  if (req.method === 'DELETE') {
    return res.status(403).json({
      error: 'Zero Destructive Operations: MongoDB delete requests are disabled.'
    });
  }

  try {
    const requestHost = getRequestHost(req);
    const databaseReady = await dbConnect();
    const domainResolution = isMainAppHost(requestHost)
      ? await resolveDomain(requestHost)
      : databaseReady
        ? await resolveDomain(requestHost)
        : { kind: 'unknown', host: requestHost, companyId: null };
    if (['inactive', 'unverified', 'removed'].includes(domainResolution.kind)) {
      return res.status(423).json({ error: 'This tenant domain is inactive or not verified.' });
    }
    if (['primary', 'secondary'].includes(domainResolution.kind)) {
      const company = await Company.findById(domainResolution.companyId).select('status').lean();
      if (!company || company.status === 'inactive') {
        return res.status(423).json({ error: 'This company is currently inactive.' });
      }
    }
    if (
      String(process.env.DOMAIN_ENFORCEMENT || '').toLowerCase() === 'true'
      && requestHost
      && domainResolution.kind === 'unknown'
    ) {
      return res.status(421).json({ error: 'This domain is not registered or active.' });
    }
    if (route === 'auth' || route.startsWith('auth/')) {
      const authRoute = route.slice('auth/'.length);
      if (!isAuthRouteAvailableOnHost(authRoute, isMainAppHost(requestHost))) {
        return res.status(404).json({ error: 'Not Found' });
      }
      if (authRoute) req.query = { ...req.query, route: authRoute };
      let companyId = ['primary', 'secondary'].includes(domainResolution.kind)
        ? domainResolution.companyId
        : VALID_COMPANY_ID;
      if (String(req.headers?.cookie || '').includes('vap_session=') && await dbConnect()) {
        const user = await getSessionUser(req);
        companyId = user?.companyId || VALID_COMPANY_ID;
        if (domainResolution.kind !== 'main' && domainResolution.kind !== 'unknown'
          && user && String(domainResolution.companyId) !== String(user.companyId || VALID_COMPANY_ID)) {
          return res.status(403).json({ error: 'Current session is not authorized for this domain.' });
        }
      } else if (['dealer-login', 'dealer-register'].includes(authRoute)) {
        const requestedCompanyId = String(req.body?.companyId || req.query?.companyId || '');
        if (/^c_[a-f0-9]{32}$/i.test(requestedCompanyId)) companyId = requestedCompanyId;
      }
      const databaseName = await resolveCompanyTenantDatabase(companyId);
      return await runWithCompanyId(companyId, () => auth(req, res), databaseName);
    }

    const selectedHandler = Object.hasOwn(handlers, route) ? handlers[route] : null;
    if (!selectedHandler) return res.status(404).json({ error: 'Not Found' });
    if (isMainAppHost(requestHost)
      && !['domains', 'portal-companies', 'manifest'].includes(route)) {
      return res.status(404).json({ error: 'Not Found' });
    }
    if (!isMainAppHost(requestHost) && route === 'portal-companies') {
      return res.status(404).json({ error: 'Not Found' });
    }
    let companyId = ['primary', 'secondary'].includes(domainResolution.kind)
      ? domainResolution.companyId
      : VALID_COMPANY_ID;
    if (String(req.headers?.cookie || '').includes('vap_session=')) {
      if (await dbConnect()) {
        const user = await getSessionUser(req);
        companyId = user?.companyId || VALID_COMPANY_ID;
        if (domainResolution.kind !== 'main' && domainResolution.kind !== 'unknown'
          && user && String(domainResolution.companyId) !== String(user.companyId || VALID_COMPANY_ID)) {
          return res.status(403).json({ error: 'Current session is not authorized for this domain.' });
        }
      }
    }
    const databaseName = await resolveCompanyTenantDatabase(companyId);
    return await runWithCompanyId(
      companyId,
      () => selectedHandler(req, res),
      databaseName
    );
  } catch (error) {
    console.error(`Unhandled API failure for ${route}:`, {
      name: error instanceof Error ? error.name : 'UnknownError',
      ...getSafeMongoLogDetails(error),
      statusCode: error?.statusCode || 500,
      step: 'apiDispatch'
    });
    if (res.headersSent || res.writableEnded) return;
    const { statusCode, message } = getApiErrorResponse(error);
    return res.status(statusCode).json({
      success: false,
      message
    });
  }
}
