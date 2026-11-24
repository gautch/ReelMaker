import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject, type Project } from '../src/model/types';
import { defaultMotion, transitionIdFor, type MotionSettings } from '../src/lyrics/motion';
import { EMPTY_HISTORY } from '../src/state/history';
import { runLyricsEdit } from '../src/ui/panels/lyricsActions';
import {
  resetMotion, setDirection, setDuration, setEasing, setEnter, setExit, setLeadIn, setOverlap, setSway, setTransition,
} from '../src/ui/panels/motionActions';

const withMotion = (o: Partial<MotionSettings> = {}): Project => ({
  ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', lyrics: { ...defaultProject.lyrics, motion: { ...defaultMotion, ...o } },
});
const motionOf = (p: Project) => p.lyrics.motion;

describe('setTransition', () => {
  it('sets a matching enter and exit', () => {
    expect(motionOf(setTransition(withMotion(), 'slide'))).toMatchObject({ enter: 'slide-in', exit: 'slide-out' });
    expect(motionOf(setTransition(withMotion(), 'move'))).toMatchObject({ enter: 'move-in', exit: 'move-out' });
    expect(motionOf(setTransition(withMotion(), 'pop'))).toMatchObject({ enter: 'pop', exit: 'pop' });
    expect(motionOf(setTransition(withMotion({ enter: 'flip', exit: 'rise' }), 'dissolve'))).toMatchObject({ enter: 'dissolve', exit: 'dissolve' });
  });
  it('ignores custom and unknown ids and an unchanged choice', () => {
    const p = withMotion();
    expect(setTransition(p, 'custom')).toBe(p);
    expect(setTransition(p, 'nope')).toBe(p);
    expect(setTransition(p, 'dissolve')).toBe(p);
  });
});

describe('separate enter and exit', () => {
  it('can make a pair that is not in the dropdown, which reads as custom', () => {
    const p = setEnter(withMotion(), 'move-in');
    expect(motionOf(p).enter).toBe('move-in');
    expect(transitionIdFor(motionOf(p).enter, motionOf(p).exit)).toBe('custom');
    expect(motionOf(setExit(p, 'move-out'))).toMatchObject({ enter: 'move-in', exit: 'move-out' });
    expect(transitionIdFor(motionOf(setExit(p, 'move-out')).enter, motionOf(setExit(p, 'move-out')).exit)).toBe('move');
  });
  it('ignore unknown ids and unchanged values', () => {
    const p = withMotion();
    expect(setEnter(p, 'dissolve')).toBe(p);
    expect(setEnter(p, 'wobble' as never)).toBe(p);
    expect(setExit(p, 'wobble' as never)).toBe(p);
  });
});

describe('numeric and choice setters', () => {
  it('clamp to the limits and ignore NaN', () => {
    expect(motionOf(setDuration(withMotion(), 9)).duration).toBe(3);
    expect(motionOf(setDuration(withMotion(), -1)).duration).toBe(0);
    expect(motionOf(setOverlap(withMotion(), -2)).overlap).toBe(0);
    expect(motionOf(setOverlap(withMotion(), 8)).overlap).toBe(3);
    expect(motionOf(setLeadIn(withMotion(), 2.5)).leadIn).toBe(2.5);
    expect(motionOf(setSway(withMotion(), 2)).sway).toBe(1);
    expect(motionOf(setSway(withMotion(), 0)).sway).toBe(0);
    const p = withMotion();
    for (const f of [setDuration, setOverlap, setLeadIn, setSway]) expect(f(p, NaN)).toBe(p);
  });
  it('set the easing and the direction and ignore unknown ones', () => {
    expect(motionOf(setEasing(withMotion(), 'linear')).easing).toBe('linear');
    expect(motionOf(setDirection(withMotion(), 'up')).direction).toBe('up');
    const p = withMotion();
    expect(setEasing(p, 'wobble' as never)).toBe(p);
    expect(setDirection(p, 'sideways' as never)).toBe(p);
  });
  it('return the same project when the value is unchanged', () => {
    const p = withMotion();
    expect(setDuration(p, 0.5)).toBe(p);
    expect(setEasing(p, 'ease-in-out')).toBe(p);
    expect(setDirection(p, 'left')).toBe(p);
    expect(setSway(p, 1)).toBe(p);
  });
});

describe('resetMotion', () => {
  it('restores the whole block and is a no-op when already default', () => {
    const p = withMotion({ enter: 'flip', duration: 2, sway: 0.2, direction: 'down' });
    expect(motionOf(resetMotion(p))).toEqual(defaultMotion);
    const d = withMotion();
    expect(resetMotion(d)).toBe(d);
  });
});

describe('undo steps', () => {
  beforeEach(() => {
    const p = withMotion();
    useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
  });
  it('each change is its own undo step and undo restores the previous motion', () => {
    const before = useStore.getState().project.lyrics.motion;
    runLyricsEdit((p) => setTransition(p, 'push'), 'Changed transition');
    runLyricsEdit((p) => setDuration(p, 1.2), 'Changed duration');
    runLyricsEdit((p) => setDirection(p, 'up'), 'Changed direction');
    expect(useStore.getState().history.past).toHaveLength(3);
    for (let i = 0; i < 3; i++) useStore.getState().undo();
    expect(useStore.getState().project.lyrics.motion).toEqual(before);
  });
});
