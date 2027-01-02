import { describe, expect, it } from 'vitest';
import { checkedUrl, fetchPublic, isPublicAddress } from './link.js';

describe('reading other sites', () => {
  it('opens only addresses of the open internet', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
      '::1', '::', 'fe80::1', 'fd00::1', '::ffff:192.168.0.1', '64:ff9b::7f00:1', 'example.com'])
      expect(isPublicAddress(address), address).toBe(false);
    for (const address of ['93.184.215.14', '2606:2800:220:1::1']) expect(isPublicAddress(address), address).toBe(true);
    for (const url of ['file:///etc/passwd', 'ftp://example.com/', 'http://user:pass@example.com/', 'http://2130706433/',
      'http://[::ffff:127.0.0.1]/'])
      expect(() => checkedUrl(url), url).toThrow();
  });

  it('refuses a name that leads inside', async () => {
    await expect(fetchPublic('http://localhost:9/')).rejects.toThrow('refused address');
  });
});
