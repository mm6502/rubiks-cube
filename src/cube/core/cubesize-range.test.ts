import { CubieManager } from '@/cube/core/cubie-manager';
import { StatePersistence } from '@/cube/core/state-persistence';
import { SUPPORTED_SIZES } from '@/cube/types';

/**
 * Characterization tests for the supported-size range narrowing (R5).
 * parseStateString must accept exactly SUPPORTED_SIZES and reject everything
 * else, including the previously accepted 8-10 range.
 */
describe('supported cube size range', () => {
    const faceColorsFor = (size: number): string => 'W'.repeat(size * size);

    const stateStringFor = (size: number): string =>
        [size, 'UDFBLR', ...Array.from({ length: 6 }, () => faceColorsFor(size))].join(':');

    it('parseStateString accepts every supported size', () => {
        for (const size of SUPPORTED_SIZES) {
            expect(StatePersistence.parseStateString(stateStringFor(size))?.cubeSize).toBe(size);
        }
    });

    it('parseStateString rejects sizes outside the supported range (8-11)', () => {
        for (const size of [8, 9, 10, 11]) {
            expect(StatePersistence.parseStateString(stateStringFor(size))).toBeNull();
        }
    });

    it('CubieManager constructs for every supported size', () => {
        for (const size of SUPPORTED_SIZES) {
            const cubies = new CubieManager(size).createAllCubies();
            expect(cubies.size).toBeGreaterThan(0);
        }
    });
});
