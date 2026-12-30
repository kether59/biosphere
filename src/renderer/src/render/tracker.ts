import type { Actor, Sighting } from '../sim/actors'
import { CellType, MAX_AGE, Medium } from '../sim/cell'
import { GROUP_SIZE } from '../sim/stats'
import type { Vec3 } from './camera'
import { findBiome, type Biome, type Landscape } from './landscape'

export type FollowKind = 'organism' | 'group' | 'zone'
export type Species = CellType | 'any'

/** Ce que la caméra doit cadrer. */
export interface Aim {
  point: Vec3
  /** Étendue du sujet, en cases. */
  radius: number
  underground: boolean
}

/** Rayon dans lequel des membres d'un même groupe sont considérés ensemble. */
const HERD_RADIUS = 32
const DEFAULT_ZONE_RADIUS = 24

const centre = (a: Actor): Vec3 => [a.x + 0.5, a.y + 0.5, a.z + 0.5]
const distance2 = (a: Actor, [x, y, z]: Vec3): number =>
  (a.x + 0.5 - x) ** 2 + (a.y + 0.5 - y) ** 2 + (a.z + 0.5 - z) ** 2

function nearest(actors: Actor[], point: Vec3): Actor | null {
  let best: Actor | null = null
  let bestD2 = Infinity
  for (const actor of actors) {
    const d2 = distance2(actor, point)
    if (d2 < bestD2) [best, bestD2] = [actor, d2]
  }
  return best
}

/**
 * Retrouve l'animal `known` dans un relevé fait `ticks` ticks plus tard. La grille ne donne pas
 * d'identité, mais trois choses suffisent : son espèce et sa lignée ne changent pas, son âge
 * avance d'un par tick, et il fait au plus un pas par tick.
 */
export function recognise(known: Actor, ticks: number, actors: Actor[]): Actor | null {
  if (ticks < 0) return null
  const age = Math.min(known.age + ticks, MAX_AGE)
  return nearest(
    actors.filter(
      (a) =>
        a.kind === known.kind &&
        a.lineage === known.lineage &&
        a.age === age &&
        Math.max(Math.abs(a.x - known.x), Math.abs(a.y - known.y), Math.abs(a.z - known.z)) <= ticks
    ),
    centre(known)
  )
}

/** Centre et étendue des membres proches de `from`, en glissant vers l'endroit le plus peuplé. */
function herdAround(members: Actor[], from: Vec3): { point: Vec3; radius: number } {
  let point = from
  let radius = 0
  for (let pass = 0; pass < 6; pass++) {
    let near = members.filter((a) => distance2(a, point) <= HERD_RADIUS ** 2)
    if (near.length === 0) {
      // Le groupe s'est éloigné d'un coup : on repart de son membre le plus proche.
      point = centre(nearest(members, point)!)
      near = members.filter((a) => distance2(a, point) <= HERD_RADIUS ** 2)
    }
    const sum = near.reduce((s, a) => [s[0] + a.x, s[1] + a.y, s[2] + a.z] as Vec3, [0, 0, 0] as Vec3)
    point = [
      sum[0] / near.length + 0.5,
      sum[1] / near.length + 0.5,
      sum[2] / near.length + 0.5
    ]
    radius = Math.sqrt(near.reduce((s, a) => s + distance2(a, point), 0) / near.length)
  }
  return { point, radius }
}

const groupKey = (a: Actor): number => (a.kind << 8) | a.clan

export interface Tracker {
  readonly kind: FollowKind
  setKind: (kind: FollowKind) => void
  setSpecies: (species: Species) => void
  /** Choisit un autre sujet : au hasard, ou le plus proche de `near`. */
  pick: (near?: Vec3) => void
  setZone: (place: Biome | Vec3) => void
  setZoneRadius: (radius: number) => void
  /** Nouveau relevé de la grille. */
  observe: (sighting: Sighting) => void
  /** Nouveau monde : oublie tout. */
  reset: (land: Landscape) => void
  /** null tant qu'il n'y a rien à suivre. */
  aim: () => Aim | null
  /** Change à chaque nouveau sujet, pour recadrer. */
  subject: () => number
  describe: () => string
}

const NAMES: Partial<Record<CellType, string>> = {
  [CellType.Herbivore]: 'Herbivore',
  [CellType.Carnivore]: 'Carnivore',
  [CellType.Omnivore]: 'Omnivore',
  [CellType.Burrower]: 'Fouisseur'
}

export function createTracker(initial: Landscape, random: () => number = Math.random): Tracker {
  let land = initial
  let kind: FollowKind = 'organism'
  let species: Species = 'any'
  let sighting: Sighting | null = null
  let subject = 0

  let actor: Actor | null = null
  let actorTick = 0
  let group: { key: number; point: Vec3; radius: number; size: number } | null = null
  /** Choix demandé, en attente d'un relevé qui contient des animaux. */
  let request: { near?: Vec3 } | null = {}

  let place: Biome | 'marked' = 'lake'
  let zone: Vec3 = findBiome(land, 'lake')
  let zoneRadius = DEFAULT_ZONE_RADIUS

  const oneOf = <T>(items: T[]): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))]

  /** Animaux de l'espèce voulue. « any » tire d'abord l'espèce : sinon la plus nombreuse gagne. */
  const candidates = (actors: Actor[]): Actor[] => {
    const wanted = species === 'any' ? oneOf([...new Set(actors.map((a) => a.kind))]) : species
    const matching = actors.filter((a) => a.kind === wanted)
    return matching.length > 0 ? matching : actors
  }

  const followActor = (next: Actor, tick: number): void => {
    actor = next
    actorTick = tick
  }

  const followGroup = (key: number, members: Actor[], from: Vec3): void => {
    group = { key, size: members.length, ...herdAround(members, from) }
  }

  const pickGroup = (actors: Actor[], near?: Vec3): void => {
    const pool = near && species === 'any' ? actors : candidates(actors)
    const groups = new Map<number, Actor[]>()
    for (const a of pool) {
      const members = groups.get(groupKey(a))
      if (members) members.push(a)
      else groups.set(groupKey(a), [a])
    }
    const largest = Math.max(...[...groups.values()].map((m) => m.length))
    let keys = [...groups].filter(([, m]) => m.length >= Math.min(GROUP_SIZE, largest)).map(([k]) => k)
    if (keys.length > 1 && !near) keys = keys.filter((key) => key !== group?.key)
    const key = near
      ? groupKey(nearest(keys.flatMap((k) => groups.get(k)!), near)!)
      : oneOf(keys)
    // Un même groupe peut avoir plusieurs foyers : on part de l'un de ses membres.
    const members = groups.get(key)!
    followGroup(key, members, near ?? centre(oneOf(members)))
  }

  const answerRequest = (): void => {
    if (!request || !sighting || sighting.actors.length === 0) return
    const { near } = request
    const { actors, tick } = sighting
    if (kind === 'organism') {
      const pool = near && species === 'any' ? actors : candidates(actors)
      followActor(near ? nearest(pool, near)! : oneOf(pool), tick)
    } else if (kind === 'group') {
      pickGroup(actors, near)
    }
    request = null
    subject++
  }

  const updateActor = ({ actors, tick }: Sighting): void => {
    if (!actor) return
    const found = recognise(actor, tick - actorTick, actors)
    if (found) return followActor(found, tick)
    // Mort : un membre du même groupe, sinon de la même espèce, sinon n'importe quel animal.
    const { kind: lost, clan } = actor
    const from = centre(actor)
    const kin = actors.filter((a) => a.kind === lost)
    const next =
      nearest(kin.filter((a) => a.clan === clan), from) ?? nearest(kin, from) ?? nearest(actors, from)
    if (next) followActor(next, tick)
    else actor = null
  }

  const updateGroup = ({ actors }: Sighting): void => {
    if (!group) return
    const { key, point } = group
    const members = actors.filter((a) => groupKey(a) === key)
    if (members.length > 0) return followGroup(key, members, point)
    // Groupe éteint : le plus proche de la même espèce, sinon de n'importe laquelle.
    const kin = actors.filter((a) => a.kind === key >> 8)
    const heir = nearest(kin, point) ?? nearest(actors, point)
    group = null
    if (heir) {
      const next = groupKey(heir)
      followGroup(next, actors.filter((a) => groupKey(a) === next), point)
      subject++
    }
  }

  const locate = (): void => {
    if (place === 'marked') return
    zone = findBiome(land, place)
    if (place !== 'underground' || !sighting) return
    // Là où vivent les fouisseurs, s'il y en a.
    const moles = sighting.actors.filter((a) => a.kind === CellType.Burrower)
    if (moles.length > 0) zone = herdAround(moles, centre(oneOf(moles))).point
  }

  const isBuried = ([x, y, z]: Vec3): boolean => y < land.ground(x, z)

  return {
    get kind() {
      return kind
    },
    setKind(next) {
      kind = next
      if (kind !== 'zone' && !(kind === 'organism' ? actor : group)) request ??= {}
      subject++
      answerRequest()
    },
    setSpecies(next) {
      species = next
      request = {}
      answerRequest()
    },
    pick(near) {
      request = { near }
      answerRequest()
    },
    setZone(next) {
      if (typeof next === 'string') place = next
      else [place, zone] = ['marked', next]
      locate()
      subject++
    },
    setZoneRadius(radius) {
      zoneRadius = radius
      subject++
    },
    observe(next) {
      sighting = next
      updateActor(next)
      updateGroup(next)
      if ((kind === 'organism' && !actor) || (kind === 'group' && !group)) request ??= {}
      answerRequest()
    },
    reset(next) {
      land = next
      sighting = null
      actor = null
      group = null
      request = {}
      if (place === 'marked') place = 'lake'
      locate()
      subject++
    },
    aim() {
      if (kind === 'zone') return { point: zone, radius: zoneRadius, underground: isBuried(zone) }
      if (kind === 'group') {
        if (!group) return null
        const underground = group.key >> 8 === CellType.Burrower
        return { point: group.point, radius: group.radius, underground }
      }
      if (!actor) return null
      return { point: centre(actor), radius: 1, underground: actor.medium === Medium.Earth }
    },
    subject: () => subject,
    describe() {
      if (kind === 'zone') {
        const inside = sighting?.actors.filter((a) => distance2(a, zone) <= zoneRadius ** 2).length
        return inside === undefined ? 'Zone fixe' : `Animaux dans la zone : ${inside}`
      }
      if (kind === 'organism' && actor) {
        return `${NAMES[actor.kind]} · groupe ${actor.clan} · âge ${actor.age}`
      }
      if (kind === 'group' && group) {
        return `${NAMES[(group.key >> 8) as CellType]}s · groupe ${group.key & 255} · ${group.size} membres`
      }
      return sighting ? 'Aucun animal à suivre' : 'Recherche…'
    }
  }
}
