import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { projects } from '../data/content'
import Reveal from './Reveal'

const COPIES = 3

function measureViewport(node) {
  const width = node.clientWidth
  const padLeft = parseFloat(getComputedStyle(node).paddingLeft) || 0
  const available = Math.max(0, width - padLeft)
  let visible = 3
  if (width < 720) visible = 1
  else if (width < 1100) visible = 2
  const gap = width < 720 ? 14 : 20
  const peek = visible === 1 ? Math.min(72, available * 0.18) : 64
  const card = Math.max(240, (available - gap * visible - peek) / visible)
  return { card, gap, visible }
}

function ArrowIcon({ direction }) {
  const d = direction === 'prev' ? 'M12.25 4.75 7 10l5.25 5.25' : 'M7.75 4.75 13 10l-5.25 5.25'
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden>
      <path d={d} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function FeaturedWork() {
  const count = projects.length
  const slides = Array.from({ length: COPIES }, (_, copy) =>
    projects.map((project, index) => ({ project, copy, index, key: `${copy}-${project.title}` })),
  ).flat()

  const viewportRef = useRef(null)
  const trackRef = useRef(null)
  const indexRef = useRef(count)
  const dragRef = useRef(null)
  const [metrics, setMetrics] = useState({ card: 360, gap: 20, visible: 3 })
  const [index, setIndex] = useState(count)
  const [dragX, setDragX] = useState(null)
  const [instant, setInstant] = useState(false)

  const step = metrics.card + metrics.gap

  const normalize = useCallback(
    (value) => {
      const mod = ((value % count) + count) % count
      return mod + count
    },
    [count],
  )

  useEffect(() => {
    indexRef.current = index
  }, [index])

  useLayoutEffect(() => {
    const node = viewportRef.current
    if (!node) return undefined

    const apply = () => setMetrics(measureViewport(node))
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!instant) return undefined
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => setInstant(false))
    })
    return () => cancelAnimationFrame(frame)
  }, [instant, index])

  const settle = useCallback(
    (value) => {
      const next = normalize(value)
      if (next === value) return
      setInstant(true)
      setIndex(next)
    },
    [normalize],
  )

  const go = (direction) => {
    setDragX(null)
    setInstant(false)
    setIndex((current) => Math.max(0, Math.min(slides.length - 1, current + direction)))
  }

  const onTransitionEnd = (event) => {
    if (event.target !== trackRef.current || event.propertyName !== 'transform') return
    if (dragRef.current) return
    const current = indexRef.current
    if (current < count || current >= count * 2) settle(current)
  }

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const track = trackRef.current
    if (!track) return
    const matrix = new DOMMatrix(getComputedStyle(track).transform)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      base: matrix.m41,
      moved: 0,
    }
    setDragX(matrix.m41)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* Pointer can already be gone on a fast release. */
    }
  }

  const onPointerMove = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const moved = event.clientX - drag.startX
    drag.moved = moved
    setDragX(drag.base + moved)
  }

  const finishDrag = (event) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    const finalX = drag.base + drag.moved
    const flick = Math.abs(drag.moved) > 48 ? (drag.moved < 0 ? 0.35 : -0.35) : 0
    const nearest = Math.round(-finalX / step + flick)
    setDragX(null)
    setInstant(false)
    setIndex(Math.max(0, Math.min(slides.length - 1, nearest)))
  }

  const translate = dragX !== null ? dragX : -index * step
  const moving = dragX !== null

  return (
    <section id="work" data-nav-theme="light" className="work-section py-20 md:py-28 lg:py-32" aria-labelledby="work-heading">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-6">
        <div className="max-w-3xl">
          <Reveal>
            <p className="font-mono text-[0.7rem] font-medium uppercase tracking-[0.22em] text-neutral-500">
              Selected work
            </p>
          </Reveal>
          <h2
            id="work-heading"
            className="mt-4 text-[clamp(2.35rem,4.5vw,4.15rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-neutral-950"
          >
            Featured <span className="work-gradient">Projects</span>
          </h2>
          <Reveal delay={120}>
            <p className="mt-5 max-w-2xl text-[1.02rem] leading-relaxed text-neutral-500 md:text-[1.08rem]">
              Real projects. Real experiences. Thoughtfully designed digital products that solve real business challenges.
            </p>
          </Reveal>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`work-viewport mt-12 md:mt-16 ${moving ? 'is-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDragStart={(event) => event.preventDefault()}
      >
        <div
          ref={trackRef}
          className="work-track"
          onTransitionEnd={onTransitionEnd}
          style={{
            gap: `${metrics.gap}px`,
            transform: `translate3d(${translate}px, 0, 0)`,
            transition: moving || instant ? 'none' : 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1)',
            paddingBottom: '50px',
          }}
        >
          {slides.map((slide) => (
            <article
              key={slide.key}
              className="work-card"
              style={{ width: `${metrics.card}px` }}
              aria-hidden={slide.copy !== 1 ? true : undefined}
            >
              <div className="work-card-media">
                <img
                  className="work-card-image"
                  src={encodeURI(slide.project.image)}
                  alt={slide.copy === 1 ? `${slide.project.title} interface` : ''}
                  loading={slide.copy === 1 && slide.index < 3 ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                />
              </div>
              <div className="work-card-body">
                <p className="work-card-category">{slide.project.category}</p>
                <h3 className="work-card-title">{slide.project.title}</h3>
                <p className="work-card-desc">{slide.project.description}</p>
                <ul className="work-card-tags">
                  {slide.project.tags.map((tag) => (
                    <li key={tag}>{tag}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="mx-auto  flex w-full max-w-7xl justify-end px-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <button type="button" className="work-arrow" aria-label="Previous projects" onClick={() => go(-1)}>
            <ArrowIcon direction="prev" />
          </button>
          <button type="button" className="work-arrow" aria-label="Next projects" onClick={() => go(1)}>
            <ArrowIcon direction="next" />
          </button>
        </div>
      </div>
    </section>
  )
}
