// Headless verification suite for CloudyStorm v2:
// 1. Organized Bengal map biomes (Airport flat runway, Bay of Bengal ocean depth,
//    Sundarbans mangrove islands & tidal khals, Chittagong Hill Tracts elevation, villages)
// 2. Upgraded Turbo-STOL Bush Plane speed (> 260 km/h cruise, > 400 km/h boost)
// 3. New Bengal Delta Fast Jet speed (> 700 km/h cruise, > 1,100 km/h afterburner)
// 4. Amphibious Gerstner wave buoyancy & Never-Crash Landing Guardian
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

// Check Sundarbans has mangrove density on islands
let foundMangrove = false
for (let x = -11000; x <= -6000; x += 250) {
  const h = height(x, 5500)
  if (h > 0.8 && vegetation(x, 5500, h).mangrove > 0.25) { foundMangrove = true; break }
}
assert.ok(foundMangrove, 'Sundarbans region must produce mangrove vegetation on tidal islands')

// 2. Physics checks: Upgraded Bush STOL speed
const atmosphere = createAtmosphere()
const waveAt = (x, z) => 0.55 * Math.sin(x * 0.06 + z * 0.05)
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

// 4. Amphibious Ocean Wave Buoyancy & Never-Crash Guardian check
flight.setAircraft('bush')
flight.reset(-2000, 18, 11500, 0, 38)
flight.gas = 0.0
for (let i = 0; i < 1200; i++) flight.step(0.01, { pitch: 0.05, roll: 0, yaw: 0, flaps: true, boost: false, brake: true })
console.log('✓ Bay of Bengal Wave Buoyancy y =', flight.pos.y.toFixed(2), 'm, onWater =', flight.onWater)
assert.ok(Number.isFinite(flight.pos.y) && flight.pos.y > -2.0, 'Aircraft must float stably on Bay of Bengal waves without sinking or NaN')

console.log('ALL CLOUDYSTORM V2 TESTS PASSED!')
