// Ground for the whole scene, from the Terrain card (e59c303b).
// Edit it and build it again: areas, paths, features and every other option are in the world-building guide.
const t = addons.terrain({ size: [64, 64], seed: 11, theme: 'meadow', trees: 16, boulders: 10, rim: { height: 12, width: 10 }, sea: { water: false },
  areas: [{ name: 'Middle', x: 32, z: 32, radius: 13, height: 0 }] })
root.add(t.group)
// the Sea prefab placed beside the terrain covers this water
if (t.sea) addons.note(JSON.stringify(t.sea))
