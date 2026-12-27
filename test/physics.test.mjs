// Headless verification suite for CloudyStorm v2:
// 1. Organized Bengal map biomes (Airport flat runway, Bay of Bengal ocean depth,
//    Sundarbans mangrove islands & tidal khals, Chittagong Hill Tracts elevation, villages)
// 2. Upgraded Turbo-STOL Bush Plane speed (> 380 km/h boost)
// 3. New Bengal Delta Fast Jet speed (> 1,050 km/h afterburner)
// 4. Zero-Jitter Climb & Liftoff Stability (0 wheel-bounce re-contacts on liftoff,
//    0 Landing Guardian false triggers while climbing over waves, 0 high-speed pitch flutter)
// 5. Amphibious Gerstner wave buoyancy & Never-Crash Landing Guardian
import assert from 'node:assert/strict'
import { height, vegetation, AIRPORT, villages } from '../src/world/map.js'
import { createAtmosphere, createFlight } from '../src/sim/physics.js'

// 1. Map & Biome checks
assert.ok(Math.abs(height(AIRPORT.x, AIRPORT.z) - AIRPORT.elev) < 0.05, 'Airport runway must be flat at elevation 9m')
assert.ok(height(-2000, 13000) < -20, 'Bay of Bengal south of coast must be deep ocean')
let maxHill = 0
for (let x = 9500; x <= 15000; x += 500) for (let z = 0; z <= 4500; z += 500) maxHill = Math.max(maxHill, height(x, z))
assert.ok(maxHill > 450, `Chittagong Hill Tracts must have 450m+ elevated ridges, got ${maxHill}`)
assert.ok(height(12600, -4200) < -5, 'Kaptai Lake valley must be submerged')
assert.ok(villages().length >= 20, 'Delta plains should populate deterministic Bangladeshi villages')

let islandSamples = 0, denseMangroveSamples = 0, foundGolpata = false
for (let x = -11200; x <= -6800; x += 220) {
  for (let z = 4800; z <= 6800; z += 220) {
    const h = height(x, z)
    const veg = vegetation(x, z, h)
    if (h > 0.35) {
      islandSamples++
      if (veg.mangrove > 0.82) denseMangroveSamples++
    } else if (h > -0.25 && h < 0.35 && veg.golpata > 0.25) {
      foundGolpata = true
    }
  }
}
const sundCanopyRatio = denseMangroveSamples / Math.max(1, islandSamples)
console.log(`✓ Sundarbans Closed-Canopy Island Coverage: ${(sundCanopyRatio * 100).toFixed(1)}% (${denseMangroveSamples}/${islandSamples}), Golpata=${foundGolpata}`)
assert.ok(sundCanopyRatio > 0.82, `Sundarbans islands must have >82% closed-canopy mangrove density, got ${(sundCanopyRatio * 100).toFixed(1)}%`)
assert.ok(foundGolpata, 'Sundarbans intertidal creek banks must populate Golpata water-palms')

// 2. Physics checks: Upgraded Bush STOL speed
const atmosphere = createAtmosphere()
const waveAt = (x, z) => 0.85 * Math.sin(x * 0.18 + z * 0.22)
const surface = (x, z) => Math.max(height(x, z), height(x, z) < -0.08 ? waveAt(x, z) : -1e9)
const flight = createFlight({ height, surface, waveAt, atmosphere })

flight.reset(AIRPORT.x, 300, AIRPORT.z, 0, 60)
flight.gas = 1.0
for (let i = 0; i < 1800; i++) flight.step(0.01, { pitch: 0, roll: 0, yaw: 0, flaps: false, boost: true, brake: false })
const bushBoostKmh = flight.tas * 3.6
console.log('✓ Bush STOL Boost Speed:', bushBoostKmh.toFixed(0), 'km/h')
assert.ok(bushBoostKmh > 380, `Expected faster Bush STOL boost > 380 km/h, got ${bushBoostKmh}`)

// 3. Physics checks: Bengal Delta Fast Jet afterburner speed
flight.setAircraft('jet')
flight.reset(AIRPORT.x, 500, AIRPORT.z, 0, 140)
flight.gas = 1.0
for (let i = 0; i < 2400; i++) flight.step(0.01, { pitch: 0, roll: 0, yaw: 0, flaps: false, boost: true, brake: false })
const jetBurnerKmh = flight.tas * 3.6
console.log('✓ Bengal Delta Jet Afterburner Speed:', jetBurnerKmh.toFixed(0), 'km/h')
assert.ok(jetBurnerKmh > 1050, `Expected Bengal Jet afterburner > 1050 km/h, got ${jetBurnerKmh}`)

// 4. Zero-Jitter Climb & Liftoff Stability + Effortless Climb/Descent Responsiveness
for (const ac of ['bush', 'jet']) {
  flight.setAircraft(ac)
  flight.reset(AIRPORT.x, AIRPORT.elev + (ac === 'jet' ? 1.31 : 1.26), AIRPORT.z + 1100, 0, 0)
  flight.gas = ac === 'jet' ? 0.85 : 0.65
  let pitchRateSignFlips = 0, prevWx = 0, guardDuringClimb = 0, groundBounces = 0, liftedOff = false
  for (let i = 0; i < 1400; i++) {
    const pitchCmd = i > 140 ? 0.75 : 0
    flight.step(0.01, { pitch: pitchCmd, roll: 0, yaw: 0, flaps: false, boost: false, brake: false })
    if (flight.ias > 20 && !flight.onGround) liftedOff = true
    else if (liftedOff && flight.onGround) groundBounces++
    if (liftedOff && flight.vel.y > 0.5) {
      guardDuringClimb = Math.max(guardDuringClimb, flight.guard)
      if (Math.abs(flight.w.x) > 0.025 && prevWx * flight.w.x < 0) pitchRateSignFlips++
      if (Math.abs(flight.w.x) > 0.025) prevWx = flight.w.x
    }
  }
  console.log(`✓ ${ac} Climb Stability: flips=${pitchRateSignFlips}, bounces=${groundBounces}, guard=${guardDuringClimb.toFixed(3)}, alt=${flight.pos.y.toFixed(1)}m, climbRate=${flight.vel.y.toFixed(1)}m/s`)
  assert.ok(liftedOff, `${ac} must lift off cleanly`)
  assert.equal(groundBounces, 0, `${ac} must lift off cleanly without runway bounce oscillation`)
  assert.equal(guardDuringClimb, 0, `${ac} Landing Guardian must stay at 0 while climbing`)
  assert.ok(pitchRateSignFlips <= 1, `${ac} must climb without pitch-rate oscillation, got ${pitchRateSignFlips} flips`)
  assert.ok(flight.pos.y > (ac === 'jet' ? 250 : 180), `${ac} climb should be brisk and effortless, got alt=${flight.pos.y}`)

  // Effortless pitch-down descent test at cruise altitude
  flight.reset(AIRPORT.x, 480, AIRPORT.z, 0, ac === 'jet' ? 145 : 72)
  for (let i = 0; i < 200; i++) {
    flight.step(0.01, { pitch: -0.82, roll: 0, yaw: 0, flaps: false, boost: false, brake: false })
  }
  console.log(`✓ ${ac} Descent Responsiveness (2.0s): vel.y=${flight.vel.y.toFixed(1)} m/s, pitch=${(flight.pitch * 57.3).toFixed(1)}°`)
  assert.ok(flight.vel.y < (ac === 'jet' ? -35 : -20), `${ac} descent must respond promptly without fighting pilot nose-down input`)
}

// Smart Auto-Throttle Takeoff Assist: starting from 0% gas on runway and simply holding Climb (pitch=0.85) lifts off effortlessly!
flight.setAircraft('bush')
flight.reset(AIRPORT.x, AIRPORT.elev + 1.26, AIRPORT.z + 1100, 0, 0)
flight.gas = 0
for (let i = 0; i < 1100; i++) flight.step(0.01, { pitch: 0.85, roll: 0, yaw: 0, flaps: false, boost: false, brake: false })
console.log(`✓ Auto-Throttle Climb Assist from 0% gas: gas=${(flight.gas * 100).toFixed(0)}%, alt=${flight.pos.y.toFixed(1)}m`)
assert.ok(!flight.onGround && flight.pos.y > 75, 'Pulling up from standstill on runway must auto-spool throttle and climb smoothly')

// Low-altitude climb directly over rough Bay of Bengal Gerstner waves must NEVER trigger Landing Guardian shaking
flight.setAircraft('bush')
flight.reset(-2000, 8, 12000, 0, 58)
flight.gas = 0.85
let maxOceanClimbGuard = 0
for (let i = 0; i < 600; i++) {
  flight.step(0.01, { pitch: 0.45, roll: 0, yaw: 0, flaps: false, boost: false, brake: false })
  if (flight.vel.y > 0) maxOceanClimbGuard = Math.max(maxOceanClimbGuard, flight.guard)
}
assert.equal(maxOceanClimbGuard, 0, 'Climbing low over Gerstner ocean waves must never trigger Landing Guardian')

// 5. Amphibious Ocean Wave Buoyancy & Never-Crash Guardian check
flight.setAircraft('bush')
flight.reset(-2000, 18, 11500, 0, 38)
flight.gas = 0.0
for (let i = 0; i < 1200; i++) flight.step(0.01, { pitch: 0.05, roll: 0, yaw: 0, flaps: true, boost: false, brake: true })
console.log('✓ Bay of Bengal Wave Buoyancy y =', flight.pos.y.toFixed(2), 'm, onWater =', flight.onWater)
assert.ok(Number.isFinite(flight.pos.y) && flight.pos.y > -2.0, 'Aircraft must float stably on Bay of Bengal waves without sinking or NaN')

console.log('ALL CLOUDYSTORM V2 TESTS PASSED!')
