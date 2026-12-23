// Rigid-body 6-DoF flight & amphibious wave-buoyancy physics supporting two selectable aircraft:
// 1. 'bush' — High-speed Turbo-STOL Amphibious Bush Plane (S2-CS1): ~310 km/h cruise, 460+ km/h boost
// 2. 'jet'  — Bengal Delta Fast Jet (S2-FJ7): ~760 km/h dry cruise, 1,250+ km/h afterburner boost!
// Includes real 3D Gerstner ocean wave buoyancy, L1/R1 speed-adaptive zero-skid flat turn,
// Never-Crash Landing Guardian, and shake-free weather presets.
import { Vector3 as V, Quaternion as Q, Euler } from 'three/webgpu'
const { sin, cos, abs, max, min, exp, sqrt, sign, PI, floor, asin, atan2, hypot } = Math
const clamp = (x, a = 0, b = 1) => max(a, min(b, x))
const G = 9.81

export const AIRCRAFT_PROFILES = {
  bush: {
    id: 'bush',
    name: 'Bush STOL',
    fullName: 'Turbo-STOL Amphibious S2-CS1',
    isJet: false,
    mass: 1120, S: 16.2, b: 11.0, c: 1.47, e: 0.84, cd0: 0.0195,
    Ix: 1320, Iy: 1880, Iz: 2720,
    // Upgraded high-output turboprop: fast cross-map cruise + strong boost!
    thrust: 13800, boost: 26000, power: 1.12e6, boostPower: 2.38e6,
    vSafeBase: 31.0, restPitch: 0.16,
    gear: [
      { p: new V(-0.996, -1.5, -0.81), k: 48000, d: 6200, main: true },
      { p: new V(0.996, -1.5, -0.81), k: 48000, d: 6200, main: true },
      { p: new V(0, -0.55, 4.08), k: 16500, d: 2500, main: false },
    ],
  },
  jet: {
    id: 'jet',
    name: 'Bengal Jet',
    fullName: 'Bengal Delta Fast Jet S2-FJ7',
    isJet: true,
    mass: 4100, S: 24.5, b: 9.6, c: 2.55, e: 0.82, cd0: 0.0135,
    Ix: 7600, Iy: 18500, Iz: 23500,
    // Afterburning turbofan: constant jet thrust -> 750+ km/h dry, 1,250+ km/h afterburner!
    thrust: 47000, boost: 96000, power: 16e6, boostPower: 38e6,
    vSafeBase: 44.0, restPitch: 0.04,
    gear: [
      { p: new V(0, -1.38, -3.35), k: 115000, d: 16000, main: false },
      { p: new V(-1.45, -1.38, 0.95), k: 185000, d: 24000, main: true },
      { p: new V(1.45, -1.38, 0.95), k: 185000, d: 24000, main: true },
    ],
  },
}

export const AIRCRAFT = AIRCRAFT_PROFILES.bush

const HULL = [
  [-5.2, 0.9, -0.18], [5.2, 0.9, -0.18], [0, -0.3, -3.2],
  [0, -0.65, 0], [0, 1.45, 4.1], [0, 0, 4.4], [0, 1.1, 0],
].map(a => new V(...a))

export const WEATHER = [
  { name: 'Dynamic', wind: 4.5, gust: 0, thermal: 0, rain: 0, snow: 0, thunder: 0, overcast: 0, dynamic: true },
  { name: 'Clear', wind: 3.2, gust: 0, thermal: 0, rain: 0, snow: 0, thunder: 0, overcast: 0 },
  { name: 'Monsoon Rain', wind: 7.0, gust: 0, thermal: 0, rain: 0.88, snow: 0, thunder: 0, overcast: 0.76 },
  { name: 'Kalboishakhi', wind: 11.5, gust: 0, thermal: 0, rain: 1, snow: 0, thunder: 1, overcast: 0.94 },
  { name: 'Calm', wind: 1.4, gust: 0, thermal: 0, rain: 0, snow: 0, thunder: 0, overcast: 0 },
]

export function createAtmosphere() {
  let weather = 0, age = 0
  const now = { name: 'Dynamic', wind: 3.2, gust: 0, thermal: 0, rain: 0, snow: 0, thunder: 0, overcast: 0 }
  function breathe(dt) {
    let w = WEATHER[weather]; age += dt
    let k = 1
    if (w.dynamic) {
      const stages = [WEATHER[1], WEATHER[1], WEATHER[2], WEATHER[3], WEATHER[4]]
      const slot = (age / 65) % stages.length, idx = floor(slot)
      w = stages[idx]
      const c = 0.5 - 0.5 * cos(age * 2 * PI / 130); k = clamp(0.65 + c * 0.5, 0.4, 1.2)
    }
    const ease = 1 - exp(-dt / 2.4)
    now.wind += (w.wind * k - now.wind) * ease
    now.gust = 0; now.thermal = 0
    for (const key of ['rain', 'snow', 'thunder', 'overcast']) now[key] += ((w[key] || 0) - now[key]) * ease
    now.name = WEATHER[weather].name
  }
  const zeroWind = new V(0, 0, 0)
  return {
    get weather() { return now },
    breathe,
    cycle() { weather = (weather + 1) % WEATHER.length; return WEATHER[weather] },
    set(i) { weather = ((i % WEATHER.length) + WEATHER.length) % WEATHER.length; return WEATHER[weather] },
    density: y => 1.225 * exp(-max(y, 0) / 9800),
    sample() { return zeroWind.set(0, 0, 0) },
  }
}

const air = new V(), airB = new V(), force = new V(), moment = new V(), Y_UP = new V(0, 1, 0)
const tmp = new V(), tmp2 = new V(), arm = new V(), pv = new V(), nrm = new V(), long = new V(), lat = new V(), fw = new V()
const inv = new Q(), dq = new Q(), eu = new Euler()

export function createFlight({ height, surface, waveAt, atmosphere }) {
  let profile = AIRCRAFT_PROFILES.bush
  const s = {
    pos: new V(), vel: new V(), q: new Q(), w: new V(),
    gas: 0, assist: true, boostActive: false,
    get profile() { return profile },
    get aircraftId() { return profile.id },
    alpha: 0, beta: 0, ias: 0, tas: 0, gload: 1, stall: 0, onGround: true, airborne: false,
    pitch: 0, yaw: 0, bank: 0, gamma: 0, wind: new V(),
    elevator: 0, aileron: 0, rudder: 0, trim: 0, flapPos: 0, airTime: 0, touch: false,
    guard: 0, scrape: 0, scrapeCool: 0, agl: 0, onWater: false, waterTime: 0,
    flatTurn: 0, flatYawRate: 0,
  }

  s.setAircraft = (id) => {
    if (!AIRCRAFT_PROFILES[id]) return profile
    profile = AIRCRAFT_PROFILES[id]
    s.w.multiplyScalar(0.35)
    return profile
  }

  function angles() {
    eu.setFromQuaternion(s.q, 'YXZ'); s.pitch = eu.x; s.yaw = -eu.y; s.bank = -eu.z
    const sp = s.vel.length(); s.gamma = sp > 1 ? asin(clamp(s.vel.y / sp, -1, 1)) : 0
  }

  s.reset = (x, y, z, heading = 0, speed = 0) => {
    s.pos.set(x, y, z)
    s.q.setFromEuler(eu.set(speed ? 0 : profile.restPitch, -heading, 0, 'YXZ'))
    s.vel.set(sin(heading) * speed, 0, -cos(heading) * speed); s.w.set(0, 0, 0)
    s.gas = speed ? 0.65 : 0; s.elevator = s.aileron = s.rudder = s.trim = s.flapPos = 0; s.airTime = 0; s.gload = 1
    s.onGround = !speed; s.airborne = !!speed; s.stall = s.alpha = s.beta = 0; s.touch = false
    s.guard = s.scrape = s.scrapeCool = 0; s.onWater = false; s.waterTime = 0
    s.flatTurn = 0; s.flatYawRate = 0; angles()
  }

  function controls(c, dt, qbar) {
    const A = profile
    const move = (a, b, rate) => a + clamp(b - a, -rate * dt, rate * dt)
    const cmdGas = c.boost ? max(s.gas, 0.92) : s.gas
    const flatActive = abs(s.flatTurn) > 0.015 && abs(c.roll) < 0.22
    let de, da, dr
    if (s.assist) {
      const p = -s.w.z, q = s.w.x, r = -s.w.y, V_ = max(s.ias, 22)
      if (s.onGround) {
        const tailRaise = !A.isJet && cmdGas > 0.35 && abs(c.pitch) < 0.12 ? clamp((s.ias - 13.5) / 13, 0, 1) * -0.16 : 0
        de = clamp(c.pitch * 0.94 + tailRaise, -1, 1)
        da = flatActive ? clamp((-s.bank * 1.4 - p) * 0.55, -0.45, 0.45) : c.roll * 0.45
        const steerGain = clamp(1.15 - s.ias / 55, 0.24, 1)
        dr = clamp((c.roll * 0.65 + s.flatTurn * 0.38) * steerGain - r * (abs(c.roll) > 0.04 || abs(s.flatTurn) > 0.04 ? 0.35 : 1.15), -1, 1)
      } else {
        let rollRateCmd
        const maxBank = A.isJet ? 1.24 : 1.10
        const rollSnappiness = A.isJet ? 3.1 : 2.4
        if (flatActive) {
          const flatBankTarget = s.flatTurn * 0.06
          rollRateCmd = clamp((flatBankTarget - s.bank) * 2.6, -1.4, 1.4)
        } else if (abs(c.roll) > 0.032) {
          const targetBank = c.roll * maxBank
          rollRateCmd = clamp((targetBank - s.bank) * rollSnappiness, -2.1, 2.1)
        } else {
          rollRateCmd = clamp(-s.bank * 0.72, -0.65, 0.65)
        }
        da = clamp((rollRateCmd - p) * (A.isJet ? 0.72 : 0.84), -1, 1)

        const vSafe = A.vSafeBase - 9.5 * clamp((cmdGas - 0.30) * 1.55, 0, 1)
        const gammaCmd = min(c.pitch * (c.pitch > 0 ? 0.78 : 0.62), max(-0.48, (s.ias - vSafe) * 0.036))
        const turnComp = 1 / max(0.42, cos(s.bank))
        // Cap commanded load factor gracefully at supersonic/high jet speeds so controls never over-G oscillate!
        const gGain = clamp(85 / max(V_, 45), 0.32, 1.52)
        const n = clamp(cos(s.gamma) * turnComp + clamp(gammaCmd - s.gamma, -0.75, 0.75) * V_ * gGain / G, -2.5, A.isJet ? 6.8 : 4.5)
        const cla = 5.18, cl0 = 0.26 + (c.flaps ? 0.50 : 0)
        const aCmd = clamp((n * A.mass * G / max(qbar * A.S, 1) - cl0) / cla, -0.17, c.flaps ? 0.23 : 0.255)
        const qCmd = (n - cos(s.bank) * cos(s.pitch)) * G / max(s.tas, 24)
        const highSpeedScale = clamp(95 / max(s.ias, 55), 0.28, 1.0)
        de = clamp(((.9 * aCmd - 0.05) / 0.28 + 2.4 * (aCmd - s.alpha) + 1.35 * (qCmd - q)) * highSpeedScale, -1, 1)
        dr = flatActive ? clamp(2.8 * s.beta - r * 0.45, -1, 1) : clamp(2.75 * s.beta + sin(s.bank) * 0.07, -1, 1)
      }
      s.elevator = move(s.elevator, de, 6.2); s.aileron = move(s.aileron, da, 6.8); s.rudder = move(s.rudder, dr, 5.6)
    } else {
      const p = -s.w.z, r = -s.w.y
      s.trim = clamp(s.trim + (c.trim || 0) * dt * 0.25, -0.6, 0.6)
      const aoaRelief = s.airborne && c.pitch > 0 ? max(0, s.alpha - 0.22) * 3.0 + max(0, s.pitch - 0.82) * 1.6 + max(0, s.w.x) * 0.4 : 0
      const flatPitchHold = !s.onGround && flatActive && abs(c.pitch) < 0.10 ? clamp(-s.gamma * 0.42 - 0.08 * s.w.x, -0.22, 0.26) : 0
      const hsDamp = clamp(110 / max(s.ias, 60), 0.35, 1.0)
      s.elevator = move(s.elevator, clamp((c.pitch * 0.84 + s.trim + flatPitchHold - aoaRelief) * hsDamp, -1, 1), 4.4)
      const flatLevel = flatActive ? clamp((s.flatTurn * 0.058 - s.bank) * 1.95 - p * 0.68, -0.85, 0.85) : 0
      s.aileron = move(s.aileron, clamp(c.roll * hsDamp + (flatActive ? flatLevel : (abs(c.roll) < 0.03 ? -s.bank * 0.16 + s.w.z * 0.12 : 0)), -1, 1), 5.6)
      const manualSlip = !s.onGround && abs(c.roll) > 0.35
      s.rudder = move(s.rudder, manualSlip ? clamp((c.yaw || 0) + 1.25 * s.beta, -1, 1) : clamp(2.2 * s.beta - r * 0.35, -1, 1), 4.8)
    }
  }

  s.step = (dt, c) => {
    const events = [], A = profile
    s.waterTime += dt
    s.boostActive = !!c.boost
    const yawCmd = clamp(c.yaw || 0, -1, 1)
    const flatEase = 1 - exp(-dt * (abs(yawCmd) > 0.02 ? 7.6 : 9.2))
    s.flatTurn += (yawCmd - s.flatTurn) * flatEase
    if (abs(s.flatTurn) < 1e-4 && abs(yawCmd) <= 0.02) s.flatTurn = 0

    const rho = atmosphere.density(s.pos.y)
    s.wind.copy(atmosphere.sample(s.pos))
    air.copy(s.vel).sub(s.wind)
    inv.copy(s.q).invert(); airB.copy(air).applyQuaternion(inv)
    const Va = airB.length(), forwardSpeed = -airB.z
    s.tas = Va; s.ias = Va * sqrt(rho / 1.225)
    s.alpha = Va > 3 ? atan2(-airB.y, forwardSpeed) : 0
    s.beta = Va > 3 ? asin(clamp(airB.x / Va, -1, 1)) : 0
    const qbar = 0.5 * rho * Va * Va
    controls(c, dt, qbar)

    const targetFlap = c.flaps ? 1 : 0
    s.flapPos += clamp(targetFlap - s.flapPos, -dt * 1.45, dt * 1.45)
    const flap = s.flapPos
    const al = s.alpha
    const stallAt = (A.isJet ? 0.36 : 0.30) - 0.015 * flap
    const sig = clamp((abs(al) - stallAt) / 0.105)
    s.stall = s.airborne ? sig : 0
    const clLin = (A.isJet ? 0.20 : 0.28) + 0.52 * flap + 5.18 * al
    const clPlate = 1.18 * sin(2 * al)
    const cl = clLin * (1 - sig) + clPlate * sig
    const cdLin = A.cd0 + clLin * clLin / (PI * A.e * (A.b * A.b / A.S))
    const ground = surface(s.pos.x, s.pos.z)
    const agl = max(s.pos.y - ground, 0.3)
    s.agl = max(0, s.pos.y - ground)
    const ge = (16 * agl / A.b) ** 2, groundFactor = ge / (1 + ge)
    const transonicDrag = A.isJet && Va > 315 ? ((Va - 315) / 140) ** 2 * 0.018 : 0
    const cd = (A.cd0 + (cdLin - A.cd0) * groundFactor + transonicDrag) * (1 - sig)
      + (0.05 + 1.5 * sin(al) ** 2) * sig + 0.048 * flap + (c.brake && s.airborne ? (A.isJet ? 0.095 : 0.068) : 0)
    const cy = -0.64 * s.beta

    force.set(0, 0, 0)
    if (Va > 0.5) {
      tmp.copy(airB).multiplyScalar(-1 / Va); force.addScaledVector(tmp, qbar * A.S * cd)
      const h = sqrt(airB.y * airB.y + airB.z * airB.z)
      if (h > 0.1) { tmp.set(0, -airB.z / h, airB.y / h); force.addScaledVector(tmp, qbar * A.S * cl) }
      force.x += qbar * A.S * cy
    }
    const boost = !!c.boost
    const cmdGas = boost ? max(s.gas, 0.92) : s.gas
    const effGas = cmdGas * (0.42 + 0.58 * cmdGas) * (1 - 0.55 * s.guard)
    const ceilStart = A.isJet ? 15000 : 11500
    const lapse = exp(-max(0, s.pos.y - ceilStart) / 7200)
    let thrust
    if (A.isJet) {
      // Turbofan + ram recovery: sustains high thrust cleanly into transonic/supersonic speeds!
      const ram = 1 + min(0.28, Va / 950)
      thrust = effGas * (boost ? A.boost : A.thrust) * ram * lapse
    } else {
      thrust = effGas * min(boost ? A.boost : A.thrust, (boost ? A.boostPower : A.power) * 0.88 / max(forwardSpeed, 1)) * lapse
    }
    if (s.pos.y > 21000) thrust *= exp(-(s.pos.y - 21000) / 2800)
    force.z -= thrust

    const p = -s.w.z, q = s.w.x, r = -s.w.y, V_ = max(Va, 14), bh = A.b / (2 * V_), ch = A.c / (2 * V_)
    const de = s.elevator, da = s.aileron, dr = s.rudder
    const cm = (0.05 - 0.92 * al) * (1 - sig) - sign(al) * 0.34 * sig - 15.5 * q * ch + 0.29 * de * (1 - 0.45 * sig) - 0.025 * flap
    const clr = -0.088 * s.beta + (-0.52 * (1 - sig) + 0.14 * sig) * p * bh + (0.11 + 0.72 * sig) * r * bh + 0.078 * da * (1 - 0.7 * sig) + 0.012 * dr
    const cn = 0.078 * s.beta - (0.12 - 0.05 * sig) * r * bh - 0.028 * p * bh + 0.058 * dr - 0.005 * da
    const pitchM = qbar * A.S * A.c * cm
    let rollM = qbar * A.S * A.b * clr, yawM = qbar * A.S * A.b * cn
    const wash = cmdGas * (A.isJet ? 520 : 320) * clamp(1 - Va / 45)
    yawM += wash * dr * 1.6
    moment.set(pitchM + wash * de, -yawM, -rollM)

    force.applyQuaternion(s.q); force.y -= A.mass * G

    // Landing gear & true Gerstner ocean wave buoyancy / hydroplaning physics
    let contacts = 0, hardest = 0, onWater = false
    const spdNow = s.vel.length()
    for (const g of A.gear) {
      arm.copy(g.p).applyQuaternion(s.q); tmp.copy(s.pos).add(arm)
      const hTerr = height(tmp.x, tmp.z)
      const isWater = hTerr < -0.08
      const waveH = isWater && waveAt ? waveAt(tmp.x, tmp.z) : 0
      const gy = (isWater ? waveH : hTerr)
      const depth = gy - tmp.y
      if (depth <= 0) continue
      if (isWater) onWater = true
      contacts++
      pv.copy(s.w).applyQuaternion(s.q).cross(arm).add(s.vel)
      hardest = max(hardest, -pv.y)
      if (isWater && waveAt) {
        // Wave surface normal so plane pitches & rolls realistically on Bay of Bengal ocean swells!
        nrm.set(waveAt(tmp.x - 1.5, tmp.z) - waveAt(tmp.x + 1.5, tmp.z), 3.0, waveAt(tmp.x, tmp.z - 1.5) - waveAt(tmp.x, tmp.z + 1.5)).normalize()
      } else if (gy > 1 && !isWater) {
        nrm.set(surface(tmp.x - 1, tmp.z) - surface(tmp.x + 1, tmp.z), 2, surface(tmp.x, tmp.z - 1) - surface(tmp.x, tmp.z + 1)).normalize()
      } else nrm.set(0, 1, 0)

      const kEff = isWater ? g.k * (0.72 + 0.42 * clamp(spdNow / 26, 0, 1)) : g.k
      const dEff = isWater ? g.d * 1.35 : g.d
      const vn = pv.dot(nrm), N = max(0, kEff * min(depth, 0.58) - dEff * vn)
      fw.set(0, 0, -1).applyQuaternion(s.q)
      const steerSign = A.isJet ? -1 : 1 // nosewheel steers opposite yaw lever sign vs tailwheel
      if (!g.main) fw.applyAxisAngle(nrm, steerSign * (s.rudder + s.flatTurn * 0.55) * (isWater ? 0.52 : 0.44) * clamp(1.25 - spdNow / 55, 0.18, 1))
      long.copy(fw).addScaledVector(nrm, -fw.dot(nrm)).normalize()
      lat.copy(long).cross(nrm)
      const vl = pv.dot(long), vs = pv.dot(lat)
      const hump = 1 - abs(clamp(spdNow / 15, 0, 2) - 1)
      const rough = isWater ? (0.042 + 0.036 * hump) : 0.022
      const mu = rough + (c.brake && g.main ? (isWater ? 0.16 : 0.48) : 0)
      const fl = -N * mu * clamp(vl / 0.4, -1, 1)
      const fs = -N * (isWater ? 0.38 : 0.80) * clamp(vs / 0.7, -1, 1)
      tmp2.copy(nrm).multiplyScalar(N).addScaledVector(long, fl).addScaledVector(lat, fs)
      force.add(tmp2)
      if (s.assist || abs(s.flatTurn) > 0.02) arm.y *= 0.30
      tmp2.crossVectors(arm, tmp2).applyQuaternion(inv); moment.add(tmp2)
    }

    if (contacts && s.airTime > 0.6) {
      events.push({ type: onWater ? 'splash' : 'touchdown', sink: hardest })
    }
    s.onGround = contacts > 0
    s.onWater = contacts > 0 && onWater
    if (s.onGround) s.airTime = 0; else s.airTime += dt
    if (s.airTime > 0.85 && !s.airborne) { s.airborne = true; events.push({ type: 'airborne' }) }
    if (s.onGround && spdNow < 28) s.airborne = false

    let scraped = false
    for (const h of HULL) {
      arm.copy(h).applyQuaternion(s.q); tmp.copy(s.pos).add(arm)
      const hT = height(tmp.x, tmp.z)
      const gy = hT < -0.08 && waveAt ? waveAt(tmp.x, tmp.z) : surface(tmp.x, tmp.z)
      const depth = gy - tmp.y
      if (depth <= 0) continue
      scraped = true
      pv.copy(s.w).applyQuaternion(s.q).cross(arm).add(s.vel)
      const kHull = A.mass * 55
      const dHull = A.mass * 5.5
      tmp2.set(-pv.x * A.mass * 0.8, max(0, kHull * min(depth, 0.55) - dHull * pv.y), -pv.z * A.mass * 0.8)
      force.add(tmp2)
      tmp2.crossVectors(arm, tmp2).applyQuaternion(inv); moment.add(tmp2)
    }
    if (scraped) {
      s.scrape += dt
      if (s.scrapeCool <= 0) events.push({ type: 'scrape' })
      s.scrapeCool = 4
    } else s.scrape = max(0, s.scrape - dt)
    s.scrapeCool -= dt

    // Never-Crash Landing Guardian (scales smoothly with aircraft mass)
    if (s.airborne && !s.onGround) {
      const vs = s.vel.y - (surface(s.pos.x + s.vel.x * 0.4, s.pos.z + s.vel.z * 0.4) - ground) * 2
      const allowed = 2.0 + agl * 0.34
      if (agl < 52 + vs * vs / 48 && -vs > allowed) {
        const need = (-vs - allowed) * A.mass / max(dt * 6, 0.05)
        force.y += min(need, A.mass * G * 5.2)
        s.guard = min(1, s.guard + dt * 3)
      } else s.guard = max(0, s.guard - dt)
    } else s.guard = max(0, s.guard - dt * 2)

    const righting = s.scrape > 0 ? 1 : s.guard * clamp(1 - agl / 32)
    if (righting > 0) {
      eu.setFromQuaternion(s.q, 'YXZ')
      const tx = s.onGround || s.scrape > 0 ? A.restPitch : 0.06, ty = eu.y
      dq.setFromEuler(eu.set(tx, ty, 0, 'YXZ'))
      s.q.slerp(dq, clamp(righting * dt * (s.scrape > 0 ? 3 : 1.6)))
      s.w.multiplyScalar(1 - clamp(righting * dt * 4))
    }

    tmp.copy(force); tmp.y += A.mass * G; tmp.applyQuaternion(inv); s.gload = tmp.y / (A.mass * G)
    s.vel.addScaledVector(force, dt / A.mass)

    // L1 / R1 Speed-Adaptive Zero-Skid Flat Turn
    if (abs(s.flatTurn) > 1e-4) {
      const hSpd = hypot(s.vel.x, s.vel.z)
      if (s.onGround) {
        const moveAuth = clamp(max(hSpd / 3.0, cmdGas * 0.32), 0, 1)
        const hiTaper = clamp(1.24 - hSpd / 55, 0.32, 1)
        s.flatYawRate = s.flatTurn * 0.98 * moveAuth * hiTaper * (s.onWater ? 0.88 : 1)
      } else {
        const rollBlend = 1 - clamp((abs(c.roll || 0) - 0.35) * 1.5, 0, 0.80)
        const lowAuth = clamp((Va - 5) / 17, 0.24, 1)
        const spdScale = clamp(68 / max(Va, 35), 0.34, 1.06)
        s.flatYawRate = s.flatTurn * 0.96 * lowAuth * spdScale * rollBlend
      }
      const dYaw = s.flatYawRate * dt
      if (abs(dYaw) > 1e-7) {
        dq.setFromAxisAngle(Y_UP, -dYaw)
        s.q.premultiply(dq).normalize()
        const cy2 = cos(dYaw), sy2 = sin(dYaw), vx = s.vel.x, vz = s.vel.z
        s.vel.x = vx * cy2 - vz * sy2
        s.vel.z = vx * sy2 + vz * cy2
      }
    } else s.flatYawRate = 0

    s.pos.addScaledVector(s.vel, dt)
    const w = s.w, Ix = A.Iy, Iy = A.Iz, Iz = A.Ix
    const ax = (moment.x - (Iz - Iy) * w.y * w.z) / Ix
    const ay = (moment.y - (Ix - Iz) * w.z * w.x) / Iy
    const az = (moment.z - (Iy - Ix) * w.x * w.y) / Iz
    w.x = clamp(w.x + ax * dt, -4.5, 4.5); w.y = clamp(w.y + ay * dt, -4.5, 4.5); w.z = clamp(w.z + az * dt, -5.2, 5.2)
    if (s.onGround && s.gas < 0.03 && s.vel.lengthSq() < 0.08) { s.vel.x *= 0.88; s.vel.z *= 0.88; w.multiplyScalar(0.92) }
    const wl = w.length()
    if (wl > 1e-6) { dq.setFromAxisAngle(tmp.copy(w).divideScalar(wl), wl * dt); s.q.multiply(dq).normalize() }

    if (!isFinite(s.pos.x) || !isFinite(s.pos.y) || !isFinite(s.pos.z) || !isFinite(s.vel.x) || !isFinite(s.q.w)) {
      s.reset(2600, 120, -2800, 0, 55)
    }
    angles()
    return events
  }
  return s
}
