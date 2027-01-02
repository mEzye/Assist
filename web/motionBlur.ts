// The "Motion blur" setting: on unless the user turned it off. Reduced motion of the system always wins.
import { rootSetting } from './rootSetting';

export const motionBlurOff = rootSetting('motion-blur', 'off');

export const motionBlurOn = () =>
  !motionBlurOff.get() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
