// A small single-spool turbojet of the 800 N class: one radial compressor stage,
// an annular combustor, one axial turbine stage and a fixed convergent nozzle.
// The cycle is the ideal Brayton cycle with real component losses. The design
// point is solved once so full power gives exactly 800 N; part power follows
// simple similarity rules (pressure rise ~ n², flow ~ n^1.5).

export const AIR = { cp: 1005, gamma: 1.4 };
export const GAS = { cp: 1150, gamma: 1.333 };
export const T0 = 288.15; // K, ISA sea level
export const P0 = 101325; // Pa
export const LHV = 43.0e6; // J/kg, Jet A-1
export const FUEL_DENSITY = 0.8; // kg/L

export const N_MAX = 98000; // rpm at full power
export const N_IDLE = 33000; // rpm at idle
export const PR_MAX = 4.0; // compressor pressure ratio at full power
export const TIT_MAX = 1100; // K, turbine inlet temperature at full power
export const TIT_IDLE = 900; // K at idle
export const ETA_C = 0.75; // radial compressor, isentropic
export const ETA_T = 0.8; // axial turbine, isentropic
export const ETA_B = 0.95; // combustion efficiency
export const ETA_M = 0.98; // bearings and pump drive
export const BURNER_LOSS = 0.05; // fraction of total pressure lost in the combustor
export const ETA_N = 0.95; // nozzle velocity coefficient squared
export const THRUST_MAX = 800; // N
export const COMPRESSOR_TIP_R = 0.0485; // m, wheel tip radius

const exp = (g) => (g - 1) / g;

function cycleAt(share, flowMax) {
  const n = share;
  const pr = 1 + (PR_MAX - 1) * n * n;
  const t3 = TIT_IDLE + (TIT_MAX - TIT_IDLE) * Math.pow((n - N_IDLE / N_MAX) / (1 - N_IDLE / N_MAX), 2);
  const t2 = T0 * (1 + (Math.pow(pr, exp(AIR.gamma)) - 1) / ETA_C);
  const work = AIR.cp * (t2 - T0);
  const fuel = (GAS.cp * (t3 - t2)) / (ETA_B * LHV - GAS.cp * t3);
  const drop = work / (GAS.cp * ETA_M * (1 + fuel));
  const t4 = t3 - drop;
  const t4s = t3 - drop / ETA_T;
  const p3 = P0 * pr * (1 - BURNER_LOSS);
  const p4 = p3 * Math.pow(t4s / t3, 1 / exp(GAS.gamma));
  const npr = p4 / P0;
  const critical = Math.pow((GAS.gamma + 1) / 2, GAS.gamma / (GAS.gamma - 1));
  // A convergent nozzle chokes above the critical ratio; below it the jet leaves at ambient pressure.
  const choked = npr > critical;
  const exitP = choked ? p4 / critical : P0;
  const t5 = t4 * (1 - ETA_N * (1 - Math.pow(exitP / p4, exp(GAS.gamma))));
  const ve = Math.sqrt(2 * GAS.cp * (t4 - t5));
  const flow = flowMax * Math.pow(n, 1.5);
  const rho5 = exitP / (287 * t5);
  const area = (flow * (1 + fuel)) / (rho5 * ve);
  const thrust = flow * (1 + fuel) * ve + (exitP - P0) * area;
  return { n, rpm: n * N_MAX, pr, t2, t3, t4, p3, p4, npr, choked, ve, flow, fuel, fuelFlow: flow * fuel, thrust, work, drop };
}

// Solve the full-power air flow that gives exactly THRUST_MAX.
const SPECIFIC = cycleAt(1, 1).thrust;
export const FLOW_MAX = THRUST_MAX / SPECIFIC;

export function engineAt(rpm) {
  const share = Math.min(1, Math.max(N_IDLE / N_MAX, rpm / N_MAX));
  const c = cycleAt(share, FLOW_MAX);
  const tip = (c.rpm * 2 * Math.PI * COMPRESSOR_TIP_R) / 60;
  return {
    ...c,
    tip,
    egtC: c.t4 - 273.15,
    titC: c.t3 - 273.15,
    litresPerMin: (c.fuelFlow / FUEL_DENSITY) * 60,
    tsfc: (c.fuelFlow * 3600) / c.thrust, // kg/(N·h)
    power: c.flow * c.work, // W absorbed by the compressor
  };
}

// The throttle maps 0..1 to idle..full rpm, as a real ECU does.
export const rpmOfThrottle = (t) => N_IDLE + (N_MAX - N_IDLE) * Math.min(1, Math.max(0, t));
