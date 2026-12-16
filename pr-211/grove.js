const t = addons.terrain({
  size: [64, 64], seed: 3, edge: 'open', tree: 'broadleaf', trees: 32,
  areas: [{ name: 'Spawn', x: 32, z: 5, radius: 4, height: 1 }, { name: 'Glade', x: 32, z: 40, radius: 5, height: 1 }],
  paths: [{ from: 'Spawn', to: 'Glade' }]
})
root.add(t.group)
