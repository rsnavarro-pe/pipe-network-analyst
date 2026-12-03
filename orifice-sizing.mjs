export function isAutoSizedOrifice(orifice) {
  return Object.hasOwn(orifice, 'targetFlowM3s') || Object.hasOwn(orifice, 'targetPressureDropPa');
}

export function sizeOrificeDiameter(targetFlowM3s, targetPressureDropPa, dischargeCoefficient, densityKgM3) {
  if (![targetFlowM3s, targetPressureDropPa, dischargeCoefficient, densityKgM3]
    .every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error('Flow, pressure drop, discharge coefficient, and fluid density must be positive finite values');
  }
  const jetVelocity = Math.sqrt(2 * (targetPressureDropPa / densityKgM3));
  const diameterM = Math.sqrt(4 * (targetFlowM3s / dischargeCoefficient) / (Math.PI * jetVelocity));
  if (!(diameterM > 0) || !Number.isFinite(diameterM)) {
    throw new Error('Required orifice diameter is outside the numerical range');
  }
  return diameterM;
}
