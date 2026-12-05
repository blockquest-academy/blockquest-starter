// Атаки боссов: замах → удар → передышка. Замах виден заранее: круг на земле наполняется, пока босс готовит удар.
// Урон проходит только в миг удара и только в круге: успел выйти или сделать рывок — «мимо!».
// Ни босс, ни герой не прыгают за один кадр: толчки растянуты на доли секунды и упираются в деревья.

// Характер каждого босса. windup — замах, strike — сам удар, recover — передышка (окно для ответного удара).
// track — какую долю замаха круг ещё следует за героем, потом застывает. push — насколько отлетает герой.
export const ATTACKS = {
  // Хранитель (урок 02): подпрыгивает, поднимает каменные кулаки и бьёт о землю — волна вокруг него.
  guardian: { windup: 0.6, strike: 0.14, recover: 0.6, track: 0.5, push: 26, cooldown: 0.5 },
  guardianRage: { windup: 0.38, strike: 0.12, recover: 0.4, track: 0.5, push: 30, cooldown: 0.3 },
  // Паук (урок 03): встаёт на дыбы и кусает, потом отбегает. Перед рывком приседает.
  spider: { windup: 0.32, strike: 0.12, recover: 0.5, track: 0.6, push: 20, cooldown: 0.6, crouch: 0.32 },
  // Древень (уроки 04–05): поднимает ветви и обрушивает их перед собой. Фаза меняет темп и размах.
  treantCalm: { windup: 0.7, strike: 0.16, recover: 0.8, track: 0.5, push: 28, cooldown: 0.35 },
  treantAngry: { windup: 0.45, strike: 0.13, recover: 0.5, track: 0.55, push: 32, cooldown: 0.2 },
  treantGiant: { windup: 0.75, strike: 0.18, recover: 0.7, track: 0.45, push: 40, cooldown: 0.35 },
};
export const KNOCK_TIME = 0.2;
export const SHOVE_TIME = 0.15;

export function beginAttack(boss, style, zone) {
  boss.attack = { phase: 'windup', t: 0, style, windup: style.windup, strike: style.strike, recover: style.recover, lockAt: style.windup * style.track, zone: { ...zone } };
}
// Шаг фаз атаки. Вернёт 'strike' в миг удара — один раз; 'done', когда передышка кончилась.
export function tickAttack(boss, dt) {
  const a = boss.attack; if (!a) return null;
  a.t += dt;
  if (a.phase === 'windup' && a.t >= a.windup) { a.phase = 'strike'; a.t = 0; return 'strike'; }
  if (a.phase === 'strike' && a.t >= a.strike) { a.phase = 'recover'; a.t = 0; return null; }
  if (a.phase === 'recover' && a.t >= a.recover) { boss.attack = null; boss.attackCooldown = a.style.cooldown; return 'done'; }
  return null;
}
export const aiming = a => a?.phase === 'windup' && a.t < a.lockAt;
export const inZone = (zone, p) => Math.hypot(p.x - zone.x, p.y - zone.y) < zone.r;

// Поза для рисования: lift — замах (0…1), slam — удар (1 в начале удара), rest — передышка гаснет к 0.
export function attackPose(boss) {
  const a = boss?.attack;
  if (!a) return { lift: 0, slam: 0, rest: 0, phase: null, k: 0 };
  if (a.phase === 'windup') { const k = Math.min(1, a.t / a.windup); return { lift: 1 - (1 - k) * (1 - k), slam: 0, rest: 0, phase: 'windup', k }; }
  if (a.phase === 'strike') { const k = Math.min(1, a.t / a.strike); return { lift: 1 - k, slam: k, rest: 0, phase: 'strike', k }; }
  const k = Math.min(1, a.t / a.recover);
  return { lift: 0, slam: 1 - k, rest: 1 - k, phase: 'recover', k };
}

// Плавный толчок: тело отъезжает на dist за time секунд, скорость гаснет к нулю. move сам обходит препятствия.
export function shove(body, from, dist, time = SHOVE_TIME) {
  const d = Math.hypot(body.x - from.x, body.y - from.y) || 1, v = dist * 2 / time;
  body.shove = { x: (body.x - from.x) / d * v, y: (body.y - from.y) / d * v, t: time, time };
}
export function tickShove(body, dt, move) {
  const s = body.shove; if (!s || s.t <= 0) return;
  const step = Math.min(dt, s.t), k = (s.t - step / 2) / s.time;
  move(body, s.x * k * step, s.y * k * step);
  s.t -= step; if (s.t <= 0) body.shove = null;
}
