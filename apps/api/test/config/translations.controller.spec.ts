import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { TranslationsController } from '../../src/config/translations.controller.js';
import { IS_PUBLIC_KEY, REQUIRED_ACTORS_KEY } from '../../src/auth/decorators/auth.decorators.js';

describe('TranslationsController', () => {
  const session = { userId: '11111111-1111-4111-8111-111111111111', actorCode: ActorCode.ACT_02 } as never;
  const prisma = { systemConfig: { findUnique: vi.fn() }, $executeRaw: vi.fn() };
  const audit = { log: vi.fn() };
  const controller = new TranslationsController(prisma as never, audit as never);
  beforeEach(() => {
    vi.clearAllMocks();
    prisma.systemConfig.findUnique.mockResolvedValue({ valueJson: { Results: 'Qabxii' } });
  });

  it('is read by everybody and changed only by the Super Admin and the Administrator', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, controller.corrections)).toBe(true);
    expect(Reflect.getMetadata(REQUIRED_ACTORS_KEY, controller.correct)).toEqual([ActorCode.ACT_01, ActorCode.ACT_02]);
  });

  it('gives the corrections of a language, none when there are none, and refuses other languages', async () => {
    expect((await controller.corrections('om')).corrections).toEqual({ Results: 'Qabxii' });
    prisma.systemConfig.findUnique.mockResolvedValue(null);
    expect((await controller.corrections('am')).corrections).toEqual({});
    await expect(controller.corrections('en')).rejects.toThrow();
    await expect(controller.corrections('iam.bootstrap_completed')).rejects.toThrow();
  });

  it('saves a correction with a record of who changed what', async () => {
    expect(await controller.correct('om', { english: 'Results', text: "Bu'aa" }, session)).toEqual({ english: 'Results', text: "Bu'aa" });
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ beforeState: { english: 'Results', text: 'Qabxii' }, afterState: { english: 'Results', text: "Bu'aa" } }));
  });

  it('takes a correction back with an empty text', async () => {
    expect(await controller.correct('om', { english: 'Results', text: '' }, session)).toEqual({ english: 'Results', text: null });
  });

  it('keeps the values the page fills in', async () => {
    const save = (english: string, text: string) => controller.correct('om', { english, text }, session);
    await expect(save('Paid {0} of {1}', 'Kaffalame {0}')).rejects.toThrow(/Keep/);
    await expect(save('Results', 'Qabxii {0}')).rejects.toThrow(/Remove/);
    await expect(save('', 'x')).rejects.toThrow();
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    await save('~Semester {0#}', 'Semisteera {0}');
    await save('{0} linked student{1}', 'Barattoota {0}');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });
});
