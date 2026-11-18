import { describe, it, expect, beforeAll } from 'vitest';

describe('AppModule Architecture Assembly', () => {
  let AppModule: any;

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://smis_app:secret@localhost:5432/mafed_smis?schema=public';
    process.env.SESSION_SECRET = 'test_session_secret_min_32_characters_long_super_entropy';

    const mod = await import('../src/app.module.js');
    AppModule = mod.AppModule;
  }, 30000);

  it('successfully defines and exports AppModule with all 16 enterprise modules', () => {
    expect(AppModule).toBeDefined();
    const imports = Reflect.getMetadata('imports', AppModule);
    expect(imports).toBeDefined();
    expect(imports.length).toBeGreaterThanOrEqual(18);
  });
});
