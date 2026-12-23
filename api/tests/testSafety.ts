const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function isLocalServiceUrl(value: string): boolean {
  const authority = value.match(/^[a-z][a-z\d+.-]*:\/\/([^/?#]*)/i)?.[1];
  if (!authority) return false;

  const hostList = authority.split('@').pop();
  if (!hostList) return false;

  return hostList.split(',').every((hostPort) => {
	const hostname = hostPort.startsWith('[')
	  ? hostPort.slice(1, hostPort.indexOf(']'))
	  : hostPort.split(':')[0];
	return LOCAL_HOSTS.has(hostname.toLowerCase().replace(/\.$/, ''));
  });
}

export function assertSafeTestTargets(params: {
  mongoUri: string | undefined;
  redisUrl: string | undefined;
  allowRemoteTest: string | undefined;
}): void {
  if (!params.mongoUri || !params.redisUrl) {
	throw new Error('API tests require both MONGODB_URI and REDIS_URL to be configured.');
  }

  const hasRemoteTarget =
	!isLocalServiceUrl(params.mongoUri) || !isLocalServiceUrl(params.redisUrl);
  if (hasRemoteTarget && params.allowRemoteTest !== '1') {
	throw new Error(
	  'Refusing to run API tests against remote MongoDB or Redis. Use local services, or set ALLOW_REMOTE_TEST=1 only for isolated remote test resources.'
	);
  }
}
