'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState, useRef } from 'react'
import { motion, MotionConfig } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Heart,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Search,
  ShoppingCart,
  Star,
  UserRound,
  X,
} from 'lucide-react'
import {
  available,
  first,
  maxQuantity,
  money,
  Product,
  PublicStore,
  Review,
} from '@/lib/model'
import { useBag } from '@/lib/cart'
import { Account, Cart, Enquiry, Newsletter, ReviewForm } from './Forms'
import { useRouter } from 'next/navigation'
export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={value + ' out of 5'}>
      {Array.from({ length: value }, (_, i) => (
        <Star key={i} fill="currentColor" />
      ))}
    </span>
  )
}
function Social({ settings: s }: { settings: PublicStore['settings'] }) {
  return (
    <div className="social">
      {s.instagram && (
        <a href={s.instagram} aria-label="Instagram">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17" cy="7" r=".5" />
          </svg>
        </a>
      )}
      {s.youtube && (
        <a href={s.youtube} aria-label="YouTube">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M5 4H19Q23 4 23 12T19 20H5Q1 20 1 12T5 4M10 8V16L17 12Z"
            />
          </svg>
        </a>
      )}
      {s.pinterest && (
        <a href={s.pinterest} aria-label="Pinterest">
          <b>℗</b>
        </a>
      )}
    </div>
  )
}
function Panel({
  title,
  shortcut,
  close,
  children,
}: {
  title: string
  shortcut?: React.ReactNode
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <motion.div
        initial={{ y: 15, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="panel"
      >
        <div className="flex justify-between items-center mb-5">
          <h2 className="flex-1">{title}</h2>
          {shortcut}
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </motion.div>
    </dialog>
  )
}
type Props = {
  store: PublicStore
  reviews: Review[]
  page: string
  id?: string
  payments: boolean
  otp: boolean
  testMode: boolean
  offline: boolean
  notifications: boolean
}
export default function Shop({
  store: s,
  reviews,
  page,
  id,
  payments,
  otp,
  testMode,
  offline,
  notifications,
}: Props) {
  const { home: h, settings: t, images: a } = s
  const bag = useBag(),
    router = useRouter()
  const [panel, open] = useState(''),
    [nav, setNav] = useState(false),
    [category, select] = useState(''),
    [query, search] = useState(''),
    [sort, order] = useState('Featured'),
    [stock, filter] = useState(false)
  const product = s.products.find((p) => p.id === id)
  const count = bag.lines.reduce((sum, line) => sum + line.quantity, 0)
  const [added, announce] = useState(0)
  const removal = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(removal.current), [])
  const toast = added > 0 && (
    <motion.div
      key={added}
      role="status"
      className="added-toast"
      initial={{ y: 8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
    >
      <CheckCircle2 /> Added to cart
    </motion.div>
  )
  const saved = s.products.filter((p) => bag.saved.includes(p.id))
  const [option, choose] = useState(''),
    [photo, show] = useState(0)
  useEffect(() => {
    useBag.persist.rehydrate()
    const params = new URLSearchParams(location.search)
    select(params.get('category') || '')
    if (params.has('account') || location.hash.includes('access_token'))
      open('My account')
    const refresh = () => {
      if (!document.hidden) router.refresh()
    }
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, 60000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [router, page, id])
  function addButton(p: Product, v = first(p)) {
    const productCount = bag.lines.reduce(
      (sum, line) => (line.id === p.id ? sum + line.quantity : sum),
      0,
    )
    const quantity =
      bag.lines.find((line) => line.id === p.id && line.variant === v.name)
        ?.quantity ?? 0
    const full = quantity >= maxQuantity(v)
    return (
      <div className="cart-action">
        <button
          className="pill"
          disabled={full}
          onClick={() => {
            bag.change({ id: p.id, variant: v.name, quantity: quantity + 1 })
            clearTimeout(removal.current)
            announce((n) => n + 1)
            removal.current = setTimeout(() => announce(0), 2000)
          }}
        >
          {!available(v) ? 'Sold out' : full ? 'Limit reached' : 'Add to Cart'}{' '}
          <ShoppingCart />
        </button>
        {productCount > 0 && (
          <span className="product-count">
            {productCount}
            <span className="sr-only"> in bag for {p.name}</span>
          </span>
        )}
      </div>
    )
  }
  function save(p: Product) {
    return (
      <button
        className="save"
        aria-label={
          bag.saved.includes(p.id) ? 'Remove from wishlist' : 'Save to wishlist'
        }
        onClick={() => bag.toggle(p.id)}
      >
        <Heart fill={bag.saved.includes(p.id) ? 'currentColor' : 'none'} />
      </button>
    )
  }
  const cards = (list: Product[], home = false) => (
    <div className="cards">
      {list.map((p) => {
        const v = first(p)
        return (
          <article key={p.id}>
            <Link href={'/product/' + p.id} className="block">
              <div className="product-photo">
                <Image
                  width={418}
                  height={418}
                  src={p.images[0]}
                  alt={p.name}
                />
                <span>{p.category}</span>
              </div>
              <h3>{p.name}</h3>
            </Link>
            {!home && save(p)}
            <strong>
              {v.compareAt > v.price && <del>{money(v.compareAt)} </del>}
              {money(v.price)}
            </strong>
            {addButton(p, v)}
          </article>
        )
      })}
      {!list.length && (
        <p className="col-span-full text-center py-6">
          No blooms here yet.{' '}
          <Link className="underline" href="/shop">
            Browse the shop
          </Link>
        </p>
      )}
    </div>
  )
  const results = s.products
    .filter(
      (p) =>
        (!category || category === p.category) &&
        (!stock || p.variants.some(available)) &&
        [p.name, p.category, p.description]
          .join(' ')
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
    )
    .sort((x, y) =>
      sort === 'Featured'
        ? Number(y.featured) - Number(x.featured)
        : sort === 'Name'
          ? x.name.localeCompare(y.name)
          : (first(x).price - first(y).price) * (sort === 'Price ↑' ? 1 : -1),
    )
  function catalogue() {
    return (
      <div className="catalog">
        <div className="filters">
          <input
            type="search"
            placeholder="Search flowers & gifts"
            aria-label="Search products"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Collection"
            value={category}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All collections</option>
            {s.categories.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            {['Featured', 'Price ↑', 'Price ↓', 'Name'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={stock}
              onChange={(e) => filter(e.target.checked)}
            />{' '}
            Available
          </label>
        </div>
        {cards(results)}
      </div>
    )
  }
  const custom = (
    <button className="text-link" onClick={() => open('Custom bouquet')}>
      Request a custom bouquet <ArrowRight />
    </button>
  )
  const viewBag = () => {
    setNav(false)
    open('Shopping bag')
  }
  const countLabel = count + (count === 1 ? ' item' : ' items')
  const about = (
    <section id="about" className="about">
      <Image
        src={a.about}
        alt="A pair of handmade crochet arrangements"
        width={1000}
        height={667}
      />
      <div>
        <h2>{h.about}</h2>
        <p>{h.story}</p>
        <button className="pill" onClick={() => open(h.about)}>
          Know More <ArrowRight />
        </button>
      </div>
    </section>
  )
  const wa = t.whatsapp && (
    <a className="whats" href={'https://wa.me/' + t.whatsapp}>
      <MessageCircle /> Chat on WhatsApp
    </a>
  )
  const contact = (
    <button
      onClick={() => {
        open('Contact')
        setNav(false)
      }}
    >
      Contact
    </button>
  )
  const links = (
    <>
      <Link href="/">Home</Link>
      <Link href="/shop">Shop</Link>
      <a href="/#about">About</a>
      {contact}
    </>
  )
  const variant =
    product &&
    (product.variants.find((x) => x.name === option) || first(product))
  const matches = reviews.filter((x) => x.product === id)
  return (
    <MotionConfig reducedMotion="user">
      <div className="store">
        <div className="announcement">
          <div>
            ♥ &nbsp;{h.announcement} &nbsp;|&nbsp; Free Shipping above{' '}
            {money(t.freeAbove)}
          </div>
          <Social settings={t} />
        </div>
        <header>
          <Link href="/">
            <Image
              unoptimized
              src={a.logo}
              alt="Kusuma — Bloomed with Love"
              width={286}
              height={92}
              priority
            />
          </Link>
          <nav className={nav ? 'expanded' : ''}>
            <Link href="/">Home</Link>
            <div className="menu">
              <Link href="/shop">Shop</Link>
              <button
                aria-label="Shop menu"
                onClick={() => open('Collections')}
              >
                <ChevronDown />
              </button>
              <div>
                <Link href="/shop">Shop all</Link>
                {s.categories.map((c) => (
                  <a
                    key={c.name}
                    href={'/shop?category=' + encodeURIComponent(c.name)}
                  >
                    {c.name}
                  </a>
                ))}
                {custom}
              </div>
            </div>
            <a href="/#about" onClick={() => setNav(false)}>
              About
            </a>
            <a href="/#reviews" onClick={() => setNav(false)}>
              Reviews
            </a>
            {contact}
          </nav>
          <div className="tools">
            <button
              aria-label="Search"
              onClick={() => {
                select('')
                open('Search')
              }}
            >
              <Search />
            </button>
            <button aria-label="Account" onClick={() => open('My account')}>
              <UserRound />
            </button>
            <button
              aria-label="Wishlist"
              onClick={() => {
                setNav(false)
                open('Wishlist')
              }}
            >
              <Heart />
              {saved.length > 0 && <i>{saved.length}</i>}
            </button>
            <button aria-label="Shopping bag" onClick={viewBag}>
              <ShoppingCart />
              <i>{count}</i>
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => setNav(!nav)}
            >
              {nav ? <X /> : <Menu />}
            </button>
          </div>
        </header>
        <span className="sr-only" role="status">
          Shopping bag, {countLabel}
        </span>
        {!panel && toast}
        {count > 0 && !panel && (
          <motion.button
            className="floating-bag"
            onClick={viewBag}
            aria-label={'Open shopping bag, ' + countLabel}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <ShoppingCart />
            <motion.span
              key={count}
              initial={{ scale: 0.7 }}
              animate={{ scale: 1 }}
            >
              {count}
            </motion.span>
          </motion.button>
        )}
        <main>
          {page === 'home' ? (
            <>
              <section className="hero">
                <Image
                  src={a.hero}
                  alt="Pink, white and violet crochet flowers in a woven pot"
                  fill
                  priority
                  quality={90}
                  sizes="100vw"
                />
                <motion.div
                  initial={{ y: 6 }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.6 }}
                >
                  <h1>{h.headline}</h1>
                  <h2>{h.subtitle}</h2>
                  <p>{h.intro}</p>
                  <Link className="pill" href="/shop">
                    {h.action} <ArrowRight />
                  </Link>
                </motion.div>
              </section>
              <section className="collections">
                <h2>{h.collections}</h2>
                <Image
                  unoptimized
                  width={90}
                  height={120}
                  src={a.sprig}
                  alt=""
                />
                <div>
                  {s.categories.map((c) => (
                    <a
                      key={c.name}
                      href={'/shop?category=' + encodeURIComponent(c.name)}
                    >
                      <span>
                        <Image src={c.image} alt="" width={220} height={220} />
                      </span>
                      {c.name}
                    </a>
                  ))}
                </div>
                <Image
                  unoptimized
                  width={90}
                  height={120}
                  src={a.sprig}
                  alt=""
                />
              </section>
              <section className="featured">
                <h2 className="rule">
                  <span>{h.featured}</span>
                </h2>
                {cards(
                  s.products.filter((p) => p.featured),
                  true,
                )}
              </section>
              <section id="reviews">
                <h2 className="rule">{h.reviews}</h2>
                <div className="praise">
                  {s.testimonials.map((r, i) => (
                    <motion.figure
                      key={i}
                      initial={{ y: 5 }}
                      whileInView={{ y: 0 }}
                      viewport={{ once: true }}
                    >
                      <Image
                        unoptimized
                        src={r.image}
                        alt=""
                        width={120}
                        height={120}
                      />
                      <figcaption>
                        “{r.text}”<cite>– {r.name}</cite>
                        <Stars value={r.rating} />
                      </figcaption>
                    </motion.figure>
                  ))}
                </div>
              </section>
              {about}
            </>
          ) : page === 'shop' ? (
            <section className="inside">
              <h1>Shop our collection</h1>
              {custom}
              {catalogue()}
            </section>
          ) : (
            product &&
            variant && (
              <section className="inside">
                <Link href="/shop">← All products</Link>
                <div className="detail">
                  <div>
                    <Image
                      className="main-photo"
                      width={600}
                      height={600}
                      alt={product.name}
                      src={product.images[photo] || product.images[0]}
                    />
                    <div className="flex gap-2 flex-wrap">
                      {product.images.map((src, i) => (
                        <button
                          aria-label={'View image ' + (i + 1)}
                          key={i}
                          onClick={() => show(i)}
                        >
                          <Image src={src} width={72} height={72} alt="" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="stack relative">
                    <small>{product.category}</small>
                    <h1>{product.name}</h1>
                    <p>{product.description}</p>
                    {product.variants.length > 1 && (
                      <fieldset className="variants">
                        <legend>Choose an option</legend>
                        {product.variants.map((v) => (
                          <label key={v.name}>
                            <input
                              type="radio"
                              name="variant"
                              value={v.name}
                              checked={variant.name === v.name}
                              disabled={!available(v)}
                              onChange={() => choose(v.name)}
                            />
                            {v.name}
                            <small>
                              {available(v) ? money(v.price) : 'Sold out'}
                            </small>
                          </label>
                        ))}
                      </fieldset>
                    )}
                    <h2>
                      {variant.compareAt > variant.price && (
                        <del>{money(variant.compareAt)} </del>
                      )}
                      {money(variant.price)}
                    </h2>
                    <p>
                      {variant.madeToOrder
                        ? 'Made to order'
                        : variant.stock + ' in stock'}
                    </p>
                    {addButton(product, variant)}
                    {custom}
                  </div>
                </div>
                <h2>Reviews ({matches.length})</h2>
                {matches.map((r) => (
                  <blockquote key={r.id}>
                    <Stars value={r.rating} /> {r.body} — {r.name}
                    {r.reply && <p>Kusuma replied “{r.reply}”</p>}
                  </blockquote>
                ))}
                {!offline && (
                  <ReviewForm
                    id={product.id}
                    account={() => open('My account')}
                  />
                )}
              </section>
            )
          )}
        </main>
        {page !== 'product' && (
          <section className="newsletter">
            <Image src={a.bow} alt="" width={230} height={210} />
            <div>
              <h2>{h.newsletter}</h2>
              <p>{h.invitation}</p>
            </div>
            {offline ? (
              <p>Subscriptions are temporarily unavailable.</p>
            ) : (
              <Newsletter />
            )}
            <Image src={a.trim} alt="" width={400} height={210} />
          </section>
        )}
        <footer>
          <Link href="/">
            <Image
              unoptimized
              src={a.foot}
              alt="Kusuma"
              width={362}
              height={184}
            />
          </Link>
          <div>
            <h3>Quick Links</h3>
            {links}
          </div>
          <div>
            <h3>Customer Care</h3>
            {s.policies.map((p) => (
              <button key={p.name} onClick={() => open(p.name)}>
                {p.name}
              </button>
            ))}
          </div>
          <div>
            <h3>Connect With Us</h3>
            <Social settings={t} />
            {t.whatsapp ? (
              <a
                className="whats"
                href={'https://wa.me/' + t.whatsapp}
                aria-label={'Contact us on WhatsApp at +' + t.whatsapp}
              >
                <MessageCircle aria-hidden="true" /> WhatsApp: +{t.whatsapp}
              </a>
            ) : (
              <button onClick={() => open('Contact')}>Send an enquiry</button>
            )}
            {t.email && (
              <a className="footer-contact" href={'mailto:' + t.email}>
                <Mail aria-hidden="true" />
                <span>
                  Email: {t.email.slice(0, t.email.lastIndexOf('@') + 1)}
                  <wbr />
                  {t.email.slice(t.email.lastIndexOf('@') + 1)}
                </span>
              </a>
            )}
            {t.phone && (
              <a className="footer-contact" href={'tel:+' + t.phone}>
                <Phone aria-hidden="true" /> Phone: +{t.phone}
              </a>
            )}
          </div>
          <p>{h.thanks}</p>
        </footer>
        <div className="copyright">
          © {new Date().getFullYear()} Kusuma. All rights reserved. &nbsp; |
          &nbsp; Handmade with love ♡
        </div>
        {panel && (
          <Panel
            key={panel}
            title={panel}
            close={() => open('')}
            shortcut={
              count > 0 && (panel === 'Search' || panel === 'Wishlist') ? (
                <button
                  className="row mr-5"
                  onClick={viewBag}
                  aria-label={'Open shopping bag, ' + countLabel}
                >
                  <ShoppingCart />
                  {count}
                </button>
              ) : null
            }
          >
            {(panel === 'Wishlist' || panel === 'Search') && toast}
            {panel === 'Shopping bag' ? (
              <Cart
                {...{ s, payments, notifications, otp, testMode, offline }}
                close={() => open('')}
              />
            ) : panel === 'My account' ? (
              offline ? (
                <p>Account access is temporarily unavailable.</p>
              ) : (
                <Account />
              )
            ) : panel === 'Search' ? (
              catalogue()
            ) : panel === 'Collections' ? (
              <div className="stack">
                {s.categories.map((c) => (
                  <a
                    key={c.name}
                    href={'/shop?category=' + encodeURIComponent(c.name)}
                  >
                    {c.name}
                  </a>
                ))}
                {custom}
              </div>
            ) : panel === 'Wishlist' ? (
              cards(saved)
            ) : panel === h.about ? (
              <div className="stack">
                <p>{h.story}</p>
                <p>{h.more}</p>
                {custom}
              </div>
            ) : ['Contact', 'Custom bouquet'].includes(panel) ? (
              <div className="stack">
                {wa}
                {t.email && <a href={'mailto:' + t.email}>{t.email}</a>}
                {panel === 'Contact' && custom}
                {offline ? (
                  <p>Enquiries are temporarily unavailable.</p>
                ) : (
                  <Enquiry custom={panel !== 'Contact'} />
                )}
              </div>
            ) : (
              <p className="whitespace-pre-line">
                {s.policies.find((p) => p.name === panel)?.text}
              </p>
            )}
          </Panel>
        )}
      </div>
    </MotionConfig>
  )
}
