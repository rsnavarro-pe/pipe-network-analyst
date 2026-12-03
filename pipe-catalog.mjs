const IN_TO_M = 0.0254;
const FT_TO_M = 0.3048;
const sizes = (pairs) => Object.freeze(pairs.map(([nps, idIn]) => Object.freeze({
  label: `${nps}" (ID ${idIn} in)`,
  diameterM: Number((idIn * IN_TO_M).toFixed(5)),
})));

export const pipeMaterials = Object.freeze([
  Object.freeze({
    id: 'steel-sch40',
    name: 'Steel ASME B36.10M · Sch 40',
    roughnessM: 0.00015 * FT_TO_M,
    sizes: sizes([
      ['1/8', 0.269], ['1/4', 0.364], ['3/8', 0.493], ['1/2', 0.622], ['3/4', 0.824],
      ['1', 1.049], ['1 1/4', 1.38], ['1 1/2', 1.61], ['2', 2.067], ['2 1/2', 2.469],
      ['3', 3.068], ['3 1/2', 3.548], ['4', 4.026], ['5', 5.047], ['6', 6.065],
      ['8', 7.981], ['10', 10.02], ['12', 11.938], ['14', 13.124], ['16', 15],
      ['18', 16.876], ['20', 18.812], ['24', 22.624],
    ]),
  }),
  Object.freeze({
    id: 'steel-sch80',
    name: 'Steel ASME B36.10M · Sch 80',
    roughnessM: 0.00015 * FT_TO_M,
    sizes: sizes([
      ['1/8', 0.215], ['1/4', 0.302], ['3/8', 0.423], ['1/2', 0.546], ['3/4', 0.742],
      ['1', 0.957], ['1 1/4', 1.278], ['1 1/2', 1.5], ['2', 1.939], ['2 1/2', 2.323],
      ['3', 2.9], ['3 1/2', 3.364], ['4', 3.826], ['5', 4.813], ['6', 5.761],
      ['8', 7.625], ['10', 9.562], ['12', 11.374], ['14', 12.5], ['16', 14.312],
      ['18', 16.124], ['20', 17.938], ['22', 19.75], ['24', 21.562],
    ]),
  }),
  Object.freeze({
    id: 'pvc-sch40',
    name: 'PVC ASTM D1785 · Sch 40',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['1/2', 0.615], ['3/4', 0.817], ['1', 1.041], ['1 1/4', 1.372], ['1 1/2', 1.601],
      ['2', 2.058], ['2 1/2', 2.457], ['3', 3.055], ['3 1/2', 3.534], ['4', 4.012],
      ['6', 6.048], ['8', 7.962], ['10', 9.998], ['12', 11.914], ['14', 13.1], ['16', 14.97],
    ]),
  }),
  Object.freeze({
    id: 'pvc-sch80',
    name: 'PVC ASTM D1785 · Sch 80',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['1/2', 0.537], ['3/4', 0.733], ['1', 0.946], ['1 1/4', 1.267], ['1 1/2', 1.488],
      ['2', 1.926], ['2 1/2', 2.306], ['3', 2.882], ['3 1/2', 3.345], ['4', 3.806],
      ['6', 5.735], ['8', 7.595], ['10', 9.528], ['12', 11.335], ['14', 12.455], ['16', 14.263],
    ]),
  }),
  Object.freeze({
    id: 'pvc-c900-dr18',
    name: 'PVC AWWA C900 · DR 18',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['4', 4.251], ['6', 6.11], ['8', 8.014], ['10', 9.83], ['12', 11.689],
      ['14', 13.549], ['16', 15.409], ['18', 17.268], ['20', 19.128], ['24', 22.847],
      ['30', 28.338], ['36', 33.917],
    ]),
  }),
  Object.freeze({
    id: 'pvc-c900-dr14',
    name: 'PVC AWWA C900 · DR 14',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['4', 4.094], ['6', 5.885], ['8', 7.718], ['10', 9.467], ['12', 11.258],
      ['14', 13.049], ['16', 14.84], ['18', 16.631], ['20', 18.422], ['24', 22.004],
    ]),
  }),
  Object.freeze({
    id: 'pvc-c900-dr25',
    name: 'PVC AWWA C900 · DR 25',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['4', 4.404], ['6', 6.331], ['8', 8.304], ['10', 10.185], ['12', 12.112],
      ['14', 14.039], ['16', 15.966], ['18', 17.893], ['20', 19.82], ['24', 23.674],
      ['30', 29.363], ['36', 35.144], ['42', 40.833], ['48', 46.614], ['54', 52.817], ['60', 56.533],
    ]),
  }),
  Object.freeze({
    id: 'hdpe-sdr11',
    name: 'HDPE PE4710 IPS · DR 11',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['3/4', 0.848], ['1', 1.062], ['1 1/4', 1.34], ['1 1/2', 1.534], ['2', 1.917],
      ['3', 2.825], ['4', 3.633], ['6', 5.348], ['8', 6.963], ['10', 8.678],
      ['12', 10.293], ['14', 11.302], ['16', 12.916], ['18', 14.531], ['20', 16.145],
      ['22', 17.76], ['24', 19.375], ['26', 20.989], ['28', 22.604], ['30', 24.218],
      ['32', 25.833], ['34', 27.447], ['36', 29.062], ['42', 33.906],
    ]),
  }),
  Object.freeze({
    id: 'hdpe-dr17',
    name: 'HDPE PE4710 IPS · DR 17',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: sizes([
      ['2', 2.079], ['3', 3.064], ['4', 3.939], ['6', 5.799], ['8', 7.549],
      ['10', 9.409], ['12', 11.16], ['14', 12.254], ['16', 14.005], ['18', 15.755],
      ['20', 17.506], ['22', 19.256], ['24', 21.007], ['26', 22.758], ['28', 24.508],
      ['30', 26.259], ['32', 28.009], ['34', 29.76], ['36', 31.511], ['42', 36.762],
      ['48', 42.014], ['54', 47.266],
    ]),
  }),
  Object.freeze({
    id: 'ductile-iron-cement',
    name: 'Ductile Iron · Class 52 · Cement-Lined',
    roughnessM: 0.001 * FT_TO_M,
    sizes: sizes([
      ['3', 3.28], ['4', 4.1], ['6', 6.16], ['8', 8.27], ['10', 10.28],
      ['12', 12.34], ['14', 14.33], ['16', 16.41], ['18', 18.49], ['20', 20.57],
      ['24', 24.73], ['30', 30.81], ['36', 36.99],
    ]),
  }),
  Object.freeze({
    id: 'copper-type-l',
    name: 'Copper (Type L)',
    roughnessM: 0.000005 * FT_TO_M,
    sizes: Object.freeze([
      { label: '1/2" (DN15)', diameterM: 0.01384 },
      { label: '3/4" (DN20)', diameterM: 0.01994 },
      { label: '1" (DN25)', diameterM: 0.02604 },
      { label: '1.5" (DN40)', diameterM: 0.03823 },
      { label: '2" (DN50)', diameterM: 0.05042 },
      { label: '3" (DN80)', diameterM: 0.07480 },
      { label: '4" (DN100)', diameterM: 0.09919 },
    ]),
  }),
]);

export const roughnessMaterials = Object.freeze([
  { id: 'plastic', name: 'New plastic (generic)', roughnessM: 0.000005 * FT_TO_M },
  { id: 'pvc', name: 'New PVC', roughnessM: 0.000005 * FT_TO_M },
  { id: 'hdpe', name: 'New HDPE PE4710', roughnessM: 0.000005 * FT_TO_M },
  { id: 'fiberglass', name: 'Fiberglass / FRP', roughnessM: 0.0000164 * FT_TO_M },
  { id: 'glass', name: 'Drawn glass tubing', roughnessM: 0.000005 * FT_TO_M },
  { id: 'rubber', name: 'Smoothed rubber', roughnessM: 0.000033 * FT_TO_M },
  { id: 'steel', name: 'New commercial steel', roughnessM: 0.00015 * FT_TO_M },
  { id: 'stainless', name: 'Stainless steel pipe', roughnessM: 0.00005 * FT_TO_M },
  { id: 'galvanized', name: 'New galvanized iron', roughnessM: 0.0005 * FT_TO_M },
  { id: 'iron', name: 'New uncoated cast iron', roughnessM: 0.00085 * FT_TO_M },
  { id: 'asphaltCast', name: 'Asphalt-dipped cast iron', roughnessM: 0.0004 * FT_TO_M },
  { id: 'copper', name: 'Copper tubing', roughnessM: 0.000005 * FT_TO_M },
  { id: 'brass', name: 'Brass tubing', roughnessM: 0.000005 * FT_TO_M },
  { id: 'aluminum', name: 'Aluminum pipe', roughnessM: 0.000005 * FT_TO_M },
  { id: 'riveted', name: 'Riveted steel (low end)', roughnessM: 0.003 * FT_TO_M },
  { id: 'ductileLined', name: 'New cement-lined ductile iron', roughnessM: 0.001 * FT_TO_M },
  { id: 'cementSteel', name: 'Cement-lined carbon steel', roughnessM: 0.005 * FT_TO_M },
  { id: 'concrete', name: 'New concrete / concrete-lined', roughnessM: 0.001 * FT_TO_M },
  { id: 'roughConcrete', name: 'Concrete (high end)', roughnessM: 0.01 * FT_TO_M },
  { id: 'wood', name: 'Wood stave', roughnessM: 0.0006 * FT_TO_M },
  { id: 'tuberculated', name: 'Tuberculated water main', roughnessM: 0.004 * FT_TO_M },
  { id: 'smooth', name: 'Hydraulically smooth (idealized)', roughnessM: 0 },
]);

export const pipeMaterialById = new Map(pipeMaterials.map((m) => [m.id, m]));
