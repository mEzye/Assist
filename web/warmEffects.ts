// The first time an effect is drawn, the graphics card prepares a program for it, which stops everything for up to a
// quarter of a second. Behind the loading screen each effect is drawn once, too small and too faint to be seen.
import { trailSample } from './motionTrail';

export async function warmEffects() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const sample = document.createElement('div');
  sample.className = 'effects-sample';
  sample.ariaHidden = 'true';
  sample.innerHTML = '<i></i><i data-effect="grain"></i><i data-effect="glass"></i><i data-effect="blur"></i>';
  const trail = trailSample();
  const moving = document.createElement('i');
  sample.append(moving);
  document.body.append(sample);
  // The graphics card has a program for each direction, and others for the weak ones.
  for (const [x, y] of [[4, 0], [0, 4], [2, 2], [1, 1], [0.5, 0.5]]) {
    trail.set(x, y);
    moving.style.filter = trail.value;
    await new Promise((resolve) => {
      requestAnimationFrame(resolve);
      setTimeout(resolve, 100);
    });
  }
  sample.remove();
  trail.remove();
}
