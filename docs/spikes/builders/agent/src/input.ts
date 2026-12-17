// Keyboard state lives outside the scene, so keys held through a restart keep working.
const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const JUMP = ['Space', 'ArrowUp'];
const GAME_KEYS = [...LEFT, ...RIGHT, ...JUMP, 'ArrowDown'];

const held = new Set<string>();
const any = (codes: string[]) => codes.some((c) => held.has(c));

export const input = {
  get dir() { return Number(any(RIGHT)) - Number(any(LEFT)); },
  get jump() { return any(JUMP); },
  /** Called once per physical press, never for key repeat. */
  onPress: (_code: string) => {},
};
export const isJump = (code: string) => JUMP.includes(code);

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  if (e.repeat || held.has(e.code)) return;
  held.add(e.code);
  input.onPress(e.code);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => held.clear());
