import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import { Vector3, type Group } from 'three'
import { hash, holdGrip, poseHeld, smoothNoise, twitch, type ArchetypeProps } from './anim'
import { Arm, Ball, Limb } from './parts'
import { createArmRig, poseArm } from './rig'

// « Le Confiné » : le monstre du défi du jour, en combinaison de confinement.
// Capuche, visière noire où brillent deux yeux, masque à gaz, gants et bottes
// de caoutchouc, parfois une bouteille d'air dans le dos. Trois tenues selon
// la place qu'il occupe dans le labyrinthe (jaune, orange, blanche).
// Calme : il respire lourdement dans son masque, la tête penchée.
// Colère : il se voûte, la tête secouée de tics, les gants tremblent.
// Attaque : il pousse des deux bras, puis frappe du droit.

/** Pivot du buste (il se voûte depuis les hanches). */
const HIPS = 1.02
const SIGN_AT = new Vector3(0, 1.38, 0.4)
const GRIP_L = new Vector3(-0.63, 0.04, 0.02)
const GRIP_R = new Vector3(0.63, 0.04, 0.02)

const target = new Vector3()
const pole = new Vector3()
const pose = new Vector3()

function Glove({ material }: { material: ArchetypeProps['mats']['secondary'] }) {
  return <Ball position={[0, 0.02, 0]} radius={0.07} material={material} scale={[0.9, 1.25, 0.75]} />
}

export function Hazmat({ look, motion, mats, sign }: ArchetypeProps) {
  const upper = useRef<Group>(null)
  const chest = useRef<Group>(null)
  const head = useRef<Group>(null)
  const held = useRef<Group>(null)
  const legL = useRef<Group>(null)
  const legR = useRef<Group>(null)
  const armL = useRef(createArmRig())
  const armR = useRef(createArmRig())
  // Équipement propre à chaque Confiné, stable d'une image à l'autre.
  const twinFilters = hash(look.phase * 13) < 0.6
  const airTank = hash(look.phase * 29) < 0.55

  useFrame(() => {
    const m = motion.current
    const h = held.current
    if (!m || !upper.current || !head.current || !h) return
    const t = m.t + look.phase
    const anger = m.anger

    // Respiration lourde dans le masque : la poitrine se gonfle, la tête suit.
    const breath = Math.sin(t * 1.7)
    chest.current?.scale.set(1 + breath * 0.02, 1 + breath * 0.015, 1 + breath * 0.035)

    let headYaw = m.engaged || look.watches ? m.lookYaw : smoothNoise(t * 0.3, 3) * 0.8
    let headTilt = 0.18 + smoothNoise(t * 0.25, 5) * 0.25
    let headPitch = breath * 0.03
    if (anger > 0) {
      // Tics de tête dans la capuche, comme s'il manquait d'air.
      headYaw += twitch(t * 3, 7, 0.12) * 0.9 * anger
      headTilt += twitch(t * 2.4, 9, 0.15) * 0.8 * anger
      headPitch += 0.3 * anger
    }
    if (m.menace > 0.5) headTilt = 0.9
    head.current.rotation.set(headPitch, headYaw, headTilt)
    // Voûté par la colère, penché vers l'avant pour frapper.
    upper.current.rotation.set(0.35 * anger + Math.max(0, m.attack) * 0.25, 0, 0)

    // Panneau tenu à deux gants, qui tremble avec lui.
    const shake = anger * 0.03
    h.position.set(SIGN_AT.x + (hash(Math.floor(t * 20)) - 0.5) * shake, SIGN_AT.y + breath * 0.01, SIGN_AT.z)
    h.rotation.set(0, 0, (hash(Math.floor(t * 20) + 3) - 0.5) * shake * 2)
    poseHeld(h, m)
    h.updateMatrix()

    for (const [rig, grip, side] of [
      [armL.current, GRIP_L, -1],
      [armR.current, GRIP_R, 1],
    ] as const) {
      // Poussée : bras tendus devant lui ; le droit arme et frappe.
      const push = Math.max(0, m.attack)
      const wind = Math.max(0, -m.attack)
      if (side === 1) pose.set(0.42 + wind * 0.35, 1.45 + wind * 0.3, 0.35 + push * 0.55 - wind * 0.3)
      else pose.set(-0.42, 1.4, 0.35 + push * 0.45)
      if (sign) holdGrip(target, grip, h, m, pose)
      else target.copy(pose)
      pole.set(side * 0.9, 1.2, -0.5)
      poseArm(rig, target, pole)
    }

    // Marche lourde, genoux pliés dans la combinaison.
    const step = Math.sin(m.walkPhase) * 0.4 * m.walk
    legL.current?.rotation.set(step, 0, 0)
    legR.current?.rotation.set(-step, 0, 0)
  })

  return (
    <group>
      {/* Jambes : combinaison ample, bottes de caoutchouc. */}
      {([
        [legL, -0.13],
        [legR, 0.13],
      ] as [RefObject<Group | null>, number][]).map(([ref, x]) => (
        <group key={x} ref={ref} position={[x, 0.95, 0]}>
          <Limb from={[0, 0, 0]} to={[0, -0.46, 0.03]} radius={0.095} material={mats.body} taper={0.9} />
          <Limb from={[0, -0.46, 0.03]} to={[0, -0.78, 0]} radius={0.085} material={mats.body} taper={0.95} />
          <Limb from={[0, -0.74, 0]} to={[0, -0.9, 0.02]} radius={0.08} material={mats.secondary} taper={1} />
          <Ball position={[0, -0.92, 0.07]} radius={0.075} material={mats.secondary} scale={[0.9, 0.55, 1.7]} />
        </group>
      ))}
      <Ball position={[0, 1.0, 0]} radius={0.2} material={mats.body} scale={[1.25, 0.75, 0.95]} />

      <group ref={upper} position={[0, HIPS, 0]}>
        <group position={[0, -HIPS, 0]}>
          <group ref={chest} position={[0, 1.42, 0]}>
            {/* Torse bouffant, ceinture, fermeture éclair. */}
            <mesh scale={[1.08, 1, 0.78]} material={mats.body}>
              <capsuleGeometry args={[0.27, 0.42, 6, 16]} />
            </mesh>
            <Ball position={[0, -0.3, 0]} radius={0.3} material={mats.secondary} scale={[1, 0.12, 0.82]} />
            <Limb from={[0, 0.3, 0.21]} to={[0, -0.26, 0.22]} radius={0.012} material={mats.secondary} taper={1} />
          </group>

          {/* Bouteille d'air dans le dos, reliée au masque. */}
          {airTank && (
            <>
              <mesh position={[0, 1.46, -0.27]} material={mats.secondary}>
                <capsuleGeometry args={[0.1, 0.36, 6, 12]} />
              </mesh>
              <Limb from={[0.08, 1.7, -0.22]} to={[0.14, 1.86, 0.05]} radius={0.02} material={mats.secondary} taper={1} />
            </>
          )}

          {/* Épaules rembourrées, bras de combinaison, gants épais. */}
          <Ball position={[-0.31, 1.66, 0]} radius={0.11} material={mats.body} />
          <Ball position={[0.31, 1.66, 0]} radius={0.11} material={mats.body} />
          <Arm rig={armL} shoulder={[-0.31, 1.66, 0]} upper={0.32} fore={0.3} radius={0.075} taper={0.9} material={mats.body} hand={<Glove material={mats.secondary} />}
            joint={<Ball position={[0, 0, 0]} radius={0.072} material={mats.body} />} />
          <Arm rig={armR} shoulder={[0.31, 1.66, 0]} upper={0.32} fore={0.3} radius={0.075} taper={0.9} material={mats.body} hand={<Glove material={mats.secondary} />}
            joint={<Ball position={[0, 0, 0]} radius={0.072} material={mats.body} />} />
          <group ref={held} position={SIGN_AT}>
            {sign}
          </group>

          {/* Tête : capuche, visière noire, deux yeux dedans, masque à gaz et filtres. */}
          <group ref={head} position={[0, 1.98, 0]}>
            <Ball position={[0, 0.01, -0.01]} radius={0.17} material={mats.body} scale={[1, 1.15, 1.02]} />
            <Ball position={[0, 0.04, 0.1]} radius={0.13} material={mats.dark} scale={[1.05, 0.72, 0.6]} />
            <Ball position={[-0.045, 0.05, 0.172]} radius={0.016} material={mats.eye} />
            <Ball position={[0.045, 0.05, 0.172]} radius={0.016} material={mats.eye} />
            <Ball position={[0, -0.08, 0.15]} radius={0.075} material={mats.secondary} scale={[1, 0.8, 0.9]} />
            {twinFilters ? (
              <>
                <Ball position={[-0.075, -0.11, 0.2]} radius={0.048} material={mats.secondary} scale={[1, 1, 0.75]} />
                <Ball position={[0.075, -0.11, 0.2]} radius={0.048} material={mats.secondary} scale={[1, 1, 0.75]} />
              </>
            ) : (
              <Ball position={[0, -0.12, 0.22]} radius={0.06} material={mats.secondary} scale={[1, 1, 0.8]} />
            )}
          </group>
        </group>
      </group>
    </group>
  )
}
