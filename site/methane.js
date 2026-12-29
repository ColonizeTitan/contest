// Tank positions relative to the methane plant. The first three face the
// second row across a common supply line. All lengths are in metres.
export const tanks = [[0, 0], [6, 0], [-6, 0], [0, -7], [6, -7], [-6, -7]];
export const outlet = 2.7, pipeHeight = .42;
const mainZ = -3.5, intakeX = 42; // plant x=6, shoreline x<=47

// Each tank owns its branch, including any new length of main it needs.
// Both the mesh and collision boxes use these local, axis-aligned runs.
export function runs(index) {
  const [x, z] = tanks[index], dz = mainZ - z;
  const parts = [{ x: outlet, z: dz/2, dx: 0, dz: Math.abs(dz) }];
  if (index === 0 || index === 2) {
    const dx = index === 0 ? intakeX - outlet : -x;
    parts.push({ x: outlet + dx/2, z: dz, dx, dz: 0, intake: index === 0 });
  }
  return parts;
}
