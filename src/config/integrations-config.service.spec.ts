import { IntegrationsConfigService } from './integrations-config.service';

describe('IntegrationsConfigService', () => {
  let service: IntegrationsConfigService;

  beforeEach(() => {
    service = new IntegrationsConfigService();
  });

  it('should initialize with safe defaults and disabled Google Places', () => {
    expect(service.isGoogleEnabled()).toBe(false);
    expect(service.isGooglePlacesConfigured()).toBe(false);
  });

  it('should return public status without exposing secrets or apiKeys', () => {
    const status = service.getPublicStatus();
    expect(status).toHaveProperty('google');
    expect(status).toHaveProperty('payment');
    expect(status.google).toHaveProperty('enabled');
    expect(status.google).toHaveProperty('configured');
    expect((status.google as any).apiKey).toBeUndefined();
    expect((status.payment as any).secret).toBeUndefined();
  });

  it('should provide typed getters for places and upi config', () => {
    const places = service.getGooglePlacesConfig();
    expect(places.apiVersion).toBe('new');
    expect(places.pageSize).toBeLessThanOrEqual(20);
    expect(places.maxRequestsPerMinute).toBeGreaterThan(0);

    const upi = service.getPaymentUpiConfig();
    expect(upi.currency).toBe('INR');
    expect(upi.payeeName).toBe('Bithaven Technology Solutions');
  });

  it('should safely reload config without crashing', () => {
    const result = service.reloadConfig();
    expect(result).toBe(true);
  });
});
