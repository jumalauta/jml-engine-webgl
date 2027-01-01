import { networkInterfaces } from 'node:os';

const parseList = (value) =>
  (value || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item !== '');

const normalizeAddress = (address) =>
  (address || '')
    .toLowerCase()
    .replace(/^::ffff:/, '')
    .replace(/%.*$/, '');

const isOwnHost = (host) =>
  host === 'localhost' ||
  host.endsWith('.localhost') ||
  host === '0.0.0.0' ||
  Object.values(networkInterfaces())
    .flat()
    .some(({ address }) => normalizeAddress(address) === host);

const getOriginHost = (origin) => {
  try {
    return new URL(origin).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return undefined;
  }
};

const isAllowed = (value, allowed) =>
  allowed.includes('*') ||
  (!!value && (allowed.includes(value) || isOwnHost(value)));

const ConnectionFilter = function (allowedClients, allowedOrigins) {
  this.allowedClients = parseList(allowedClients);
  this.allowedOrigins = parseList(allowedOrigins);
};

ConnectionFilter.prototype.getRejectReason = function (address, origin) {
  const client = normalizeAddress(address);
  if (!isAllowed(client, this.allowedClients)) {
    return `Client ${client} is not allowed, add it to TOOL_SERVER_ALLOWED_CLIENTS`;
  }

  if (
    origin !== undefined &&
    !isAllowed(getOriginHost(origin), this.allowedOrigins)
  ) {
    return `Origin ${origin} is not allowed, add its host name to TOOL_SERVER_ALLOWED_ORIGINS`;
  }

  return undefined;
};

export { ConnectionFilter };
