import * as THREE from 'three';

export interface DimensionLabelAnchor {
  id: string;
  text: string;
  subText?: string;
  worldPos: THREE.Vector3;
  tone: 'wood' | 'car';
}

export interface DimensionGuidesRig {
  woodGroup: THREE.Group;
  carGroup: THREE.Group;
  setVisible: (visible: boolean) => void;
  updateWoodDimensions: (isOnEdge: boolean) => void;
  getAnchors: (woodX: number, woodZ: number, carX: number, carZ: number, isOnEdge: boolean) => DimensionLabelAnchor[];
}

function buildDimensionSegment(
  start: THREE.Vector3,
  end: THREE.Vector3,
  extStart: THREE.Vector3,
  extEnd: THREE.Vector3,
  color: number
): THREE.Group {
  const grp = new THREE.Group();

  const pts = [extStart, start, start, end, end, extEnd];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const lineMat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  grp.add(lines);

  const dir = new THREE.Vector3().subVectors(end, start).normalize();
  const coneGeo = new THREE.ConeGeometry(0.18, 0.52, 10);
  const coneMat = new THREE.MeshBasicMaterial({ color });

  const coneEnd = new THREE.Mesh(coneGeo, coneMat);
  coneEnd.position.copy(end).addScaledVector(dir, -0.26);
  coneEnd.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const coneStart = new THREE.Mesh(coneGeo, coneMat);
  coneStart.position.copy(start).addScaledVector(dir, 0.26);
  coneStart.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());

  grp.add(coneStart, coneEnd);
  return grp;
}

export function createDimensionGuides(): DimensionGuidesRig {
  const woodColor = 0x9a3412; // Warm amber-brown callout
  const carColor = 0x0f172a;  // Deep charcoal-slate callout for Rolls-Royce

  const woodGroup = new THREE.Group();
  woodGroup.name = 'WoodDimensionGuides';

  const carGroup = new THREE.Group();
  carGroup.name = 'CarDimensionGuides';

  // --- WOOD BLOCK DIMENSIONS (12 × 6 × 3 cm, placed on outer -Z and -X sides) ---
  let woodFlatGroup: THREE.Group;
  let woodEdgeGroup: THREE.Group;

  function buildWoodGuideSet(w: number, h: number): THREE.Group {
    const g = new THREE.Group();
    const halfX = 6.0;
    const halfZ = w / 2;

    // 1. Length: 12 cm
    const lenZ = -(halfZ + 2.0);
    g.add(
      buildDimensionSegment(
        new THREE.Vector3(-halfX, 0.08, lenZ),
        new THREE.Vector3(halfX, 0.08, lenZ),
        new THREE.Vector3(-halfX, 0.08, -halfZ - 0.15),
        new THREE.Vector3(halfX, 0.08, -halfZ - 0.15),
        woodColor
      )
    );

    // 2. Width: 6 cm or 3 cm
    const widX = -(halfX + 2.0);
    g.add(
      buildDimensionSegment(
        new THREE.Vector3(widX, 0.08, -halfZ),
        new THREE.Vector3(widX, 0.08, halfZ),
        new THREE.Vector3(-halfX - 0.15, 0.08, -halfZ),
        new THREE.Vector3(-halfX - 0.15, 0.08, halfZ),
        woodColor
      )
    );

    // 3. Height: 3 cm or 6 cm
    const hX = -(halfX + 1.5);
    const hZ = -(halfZ + 0.9);
    g.add(
      buildDimensionSegment(
        new THREE.Vector3(hX, 0.02, hZ),
        new THREE.Vector3(hX, h, hZ),
        new THREE.Vector3(-halfX - 0.15, 0.02, -halfZ),
        new THREE.Vector3(-halfX - 0.15, h, -halfZ),
        woodColor
      )
    );

    return g;
  }

  woodFlatGroup = buildWoodGuideSet(6.0, 3.0);
  woodEdgeGroup = buildWoodGuideSet(3.0, 6.0);
  woodEdgeGroup.visible = false;
  woodGroup.add(woodFlatGroup, woodEdgeGroup);

  // --- ROLLS-ROYCE PHANTOM 1:20 DIMENSIONS (27 × 10 × 8 cm, placed on outer +Z and -X sides) ---
  // 1. Length: 27 cm along X (offset to +Z outer side, z = +7.4)
  carGroup.add(
    buildDimensionSegment(
      new THREE.Vector3(-13.5, 0.1, 7.4),
      new THREE.Vector3(13.5, 0.1, 7.4),
      new THREE.Vector3(-13.5, 0.1, 5.15),
      new THREE.Vector3(13.5, 0.1, 5.15),
      carColor
    )
  );

  // 2. Width: 10 cm along Z (at -X rear end, x = -15.8)
  carGroup.add(
    buildDimensionSegment(
      new THREE.Vector3(-15.8, 0.1, -5.0),
      new THREE.Vector3(-15.8, 0.1, 5.0),
      new THREE.Vector3(-13.65, 0.1, -5.0),
      new THREE.Vector3(-13.65, 0.1, 5.0),
      carColor
    )
  );

  // 3. Height: 8 cm along Y (at -X, +Z rear corner)
  carGroup.add(
    buildDimensionSegment(
      new THREE.Vector3(-14.8, 0.02, 6.2),
      new THREE.Vector3(-14.8, 8.0, 6.2),
      new THREE.Vector3(-13.5, 0.02, 5.0),
      new THREE.Vector3(-6.0, 8.0, 3.6),
      carColor
    )
  );

  const setVisible = (visible: boolean) => {
    woodGroup.visible = visible;
    carGroup.visible = visible;
  };

  const updateWoodDimensions = (isOnEdge: boolean) => {
    woodFlatGroup.visible = !isOnEdge;
    woodEdgeGroup.visible = isOnEdge;
  };

  const getAnchors = (
    woodX: number,
    woodZ: number,
    carX: number,
    carZ: number,
    isOnEdge: boolean
  ): DimensionLabelAnchor[] => {
    const w = isOnEdge ? 3.0 : 6.0;
    const h = isOnEdge ? 6.0 : 3.0;
    const halfZ = w / 2;

    return [
      // Wood block labels
      {
        id: 'wood-length',
        text: 'Dài: 12 cm',
        subText: isOnEdge ? 'Đáy 12×3 = 36 cm²' : 'Đáy 12×6 = 72 cm²',
        worldPos: new THREE.Vector3(woodX, 0.4, woodZ - (halfZ + 2.9)),
        tone: 'wood',
      },
      {
        id: 'wood-width',
        text: `Rộng: ${w} cm`,
        worldPos: new THREE.Vector3(woodX - 9.0, 0.4, woodZ),
        tone: 'wood',
      },
      {
        id: 'wood-height',
        text: `Cao: ${h} cm`,
        worldPos: new THREE.Vector3(woodX - 8.2, h * 0.62, woodZ - (halfZ + 1.4)),
        tone: 'wood',
      },

      // Rolls-Royce Phantom 1:20 labels
      {
        id: 'car-length',
        text: 'Dài: 27 cm',
        subText: 'Rolls-Royce 1:20 · ~700 g',
        worldPos: new THREE.Vector3(carX, 0.5, carZ + 8.5),
        tone: 'car',
      },
      {
        id: 'car-width',
        text: 'Rộng: 10 cm',
        worldPos: new THREE.Vector3(carX - 16.8, 0.5, carZ),
        tone: 'car',
      },
      {
        id: 'car-height',
        text: 'Cao: 8 cm',
        worldPos: new THREE.Vector3(carX - 15.6, 4.4, carZ + 6.9),
        tone: 'car',
      },
    ];
  };

  return {
    woodGroup,
    carGroup,
    setVisible,
    updateWoodDimensions,
    getAnchors,
  };
}
