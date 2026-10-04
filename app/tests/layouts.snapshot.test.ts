import { describe, it, expect } from 'vitest';
import { layouts } from '../src/layouts/registry';
import { makeInput } from './fixtures';
import type { Ratio } from '../src/model/types';

describe('layout draw-command snapshots', () => {
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      it(`${def.id} ${ratio}`, () => {
        expect(def.render(makeInput({ position: def.defaultPosition }, ratio))).toMatchSnapshot();
      });
    }
  }
});
