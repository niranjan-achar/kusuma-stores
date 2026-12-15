'use client'
import { useState, useEffect } from 'react'
import { request, message } from '@/lib/client'
import {
  money,
  type Order,
  type Product,
  type Store,
  type Review,
  type Profile,
} from '@/lib/model'
import {
  ArrowDown,
  ArrowUp,
  ArrowLeft,
  ChevronDown,
  ImagePlus,
  Menu,
  Trash2,
  Upload,
  Store as StoreIcon,
  ShoppingBag,
  Flower2,
  ChartNoAxesColumn,
  Eye,
  EyeOff,
} from 'lucide-react'
type Snapshot = {
  version: number
  content: Store
  orders: Order[]
  reviews: Review[]
  enquiries: {
    id: string
    email: string
    custom: boolean
    resolved: boolean
    body: string
    name: string
  }[]
  subscriptions: { email: string }[]
  customers: (Profile & { id: string; email: string })[]
  failed: { id: string; order_id: string; channel: string; event: string }[]
}
type Change = (f: (s: Store) => void) => void
function Field({
  name,
  value,
  update,
  options,
}: {
  name: string
  value: string | number | boolean
  update: (v: string | number | boolean) => void
  options?: string[]
}) {
  const label =
    name.replace(/([A-Z])/g, ' $1') +
    (['price', 'compareAt', 'minimum', 'shipping', 'freeAbove'].includes(name)
      ? ' (₹)'
      : '')
  const mandatory = ![
    'email',
    'phone',
    'whatsapp',
    'instagram',
    'youtube',
    'pinterest',
    'expires',
  ].includes(name)
  const type =
    typeof value === 'number'
      ? 'number'
      : name === 'phone'
        ? 'tel'
        : name === 'expires'
          ? 'date'
          : 'text'
  if (typeof value === 'boolean')
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value}
          onChange={(e) => update(e.target.checked)}
        />{' '}
        {label}
      </label>
    )
  return (
    <label>
      {label}
      {options ? (
        <select
          required={mandatory}
          value={value}
          onChange={(e) => update(e.target.value)}
        >
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : [
          'story',
          'more',
          'description',
          'text',
          'thanks',
          'intro',
          'headline',
        ].includes(name) ? (
        <textarea
          required={mandatory}
          value={value}
          onChange={(e) => update(e.target.value)}
        />
      ) : (
        <input
          required={mandatory}
          type={type}
          min="0"
          value={value}
          onChange={(e) =>
            update(
              typeof value === 'number'
                ? Number(e.target.value)
                : e.target.value,
            )
          }
        />
      )}
    </label>
  )
}
function Fields<T extends object>({
  row,
  on,
  exclude = [],
}: {
  row: T
  on: (v: Partial<T>) => void
  exclude?: string[]
}) {
  return (
    <div className="fields">
      {Object.entries(row)
        .filter(
          ([k, v]) =>
            !exclude.includes(k) &&
            ['string', 'number', 'boolean'].includes(typeof v),
        )
        .map(([k, v]) => (
          <Field
            key={k}
            name={k}
            value={v}
            update={(value) => on({ [k]: value } as Partial<T>)}
          />
        ))}
    </div>
  )
}
function ImageField({
  src,
  update,
  label,
  required = false,
}: {
  src: string
  update: (s: string) => void
  label: string
  required?: boolean
}) {
  const [note, say] = useState('')
  const uploading = note === 'Uploading…'
  return (
    <div className="image-field">
      {src ? (
        <img alt={label} src={src} />
      ) : (
        <span className="empty-image">
          <ImagePlus />
        </span>
      )}
      <span className={required ? 'required-mark' : ''}>{label}</span>
      <label className="upload-button" aria-busy={uploading}>
        <Upload aria-hidden="true" />
        {uploading ? 'Uploading…' : 'Upload'}
        <input
          type="file"
          disabled={uploading}
          aria-label={'Upload ' + label}
          accept="image/png,image/jpeg,image/avif,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            const data = new FormData()
            data.set('image', file)
            e.target.value = ''
            say('Uploading…')
            try {
              const res = await fetch('/api/upload', {
                method: 'POST',
                body: data,
              })
              const result = await res.json()
              if (!res.ok) throw Error(result.error)
              update(result.url)
              say('Uploaded. Save to publish.')
            } catch (e) {
              say(message(e))
            }
          }}
        />
      </label>
      <output aria-live="polite">{!uploading && note}</output>
    </div>
  )
}
function Controls({
  i,
  count,
  action,
}: {
  i: number
  count: number
  action: (to: number) => void
}) {
  return (
    <div className="row">
      <button aria-label="Move up" disabled={!i} onClick={() => action(i - 1)}>
        <ArrowUp />
      </button>
      <button
        aria-label="Move down"
        disabled={i === count - 1}
        onClick={() => action(i + 1)}
      >
        <ArrowDown />
      </button>
      <button
        aria-label="Delete"
        onClick={() => {
          if (confirm('Remove this entry? Save changes to publish.')) action(-1)
        }}
      >
        <Trash2 />
      </button>
    </div>
  )
}
function move<T>(items: T[], from: number, to: number) {
  const [item] = items.splice(from, 1)
  if (to >= 0) items.splice(to, 0, item)
}
function Products({ s, edit }: { s: Store; edit: Change }) {
  const [selected, pick] = useState(''),
    [search, find] = useState('')
  const i = s.products.findIndex((p) => p.id === selected),
    p = s.products[i]
  const change = (fn: (p: Product) => void) =>
    edit((s) => {
      const target = s.products.find((x) => x.id === selected)
      if (target) fn(target)
    })
  const visible = s.products.filter((x) =>
    x.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const blank = {
    name: 'Standard',
    price: 1,
    compareAt: 0,
    stock: 0,
    madeToOrder: false,
  }
  return (
    <>
      {!p ? (
        <>
          <div className="row product-actions">
            <input
              type="search"
              aria-label="Find a product"
              value={search}
              onChange={(e) => find(e.target.value)}
              placeholder="Find a product"
            />
            <button
              className="pill"
              onClick={() => {
                const id = crypto.randomUUID()
                edit((s) =>
                  s.products.push({
                    id,
                    name: 'New product',
                    description: '',
                    category: s.categories[0]?.name || '',
                    images: [],
                    published: false,
                    featured: false,
                    variants: [blank],
                  }),
                )
                pick(id)
              }}
            >
              Add product
            </button>
          </div>
          <div className="product-grid">
            {visible.map((x) => (
              <button key={x.id} onClick={() => pick(x.id)}>
                {x.images[0] ? (
                  <img src={x.images[0]} alt="" loading="lazy" />
                ) : (
                  <span className="empty-image">
                    <ImagePlus />
                  </span>
                )}
                <span>{x.name || 'Untitled product'}</span>
                <span className="product-info">
                  <small data-live={x.published}>
                    {x.published ? 'Published' : 'Draft'}
                  </small>
                  <strong>
                    {x.variants.length ? money(x.variants[0].price) : '—'}
                  </strong>
                </span>
              </button>
            ))}
          </div>
          {!visible.length && (
            <p>
              {search
                ? 'No matching products.'
                : 'Add your first product to get started.'}
            </p>
          )}
        </>
      ) : (
        <div className="stack product-editor" key={p.id}>
          <div className="row justify-between">
            <button className="text-link" onClick={() => pick('')}>
              <ArrowLeft />
              All products
            </button>
            <Controls
              i={i}
              count={s.products.length}
              action={(to) => edit((s) => move(s.products, i, to))}
            />
          </div>
          <Fields
            row={p}
            exclude={['category', 'id']}
            on={(v) => change((x) => Object.assign(x, v))}
          />
          <Field
            name="category"
            value={p.category}
            options={s.categories.map((c) => c.name)}
            update={(v) => change((x) => (x.category = String(v)))}
          />
          <h3>Product photos</h3>
          {p.images.map((image, j) => (
            <div key={j} className="row">
              <ImageField
                label="Replace photo"
                src={image}
                update={(url) => change((x) => (x.images[j] = url))}
              />
              <Controls
                i={j}
                count={p.images.length}
                action={(to) => change((x) => move(x.images, j, to))}
              />
            </div>
          ))}
          <ImageField
            label="Add a photo"
            src=""
            required={!p.images.length}
            update={(url) => change((x) => x.images.push(url))}
          />
          <h3>Variants and inventory</h3>
          <small>
            Set compare at to the original price or 0. Made-to-order options
            have no stock limit.
          </small>
          {p.variants.map((v, j) => (
            <section key={j}>
              <Fields
                row={v}
                on={(v) => change((x) => Object.assign(x.variants[j], v))}
              />
              <Controls
                i={j}
                count={p.variants.length}
                action={(to) => change((x) => move(x.variants, j, to))}
              />
            </section>
          ))}
          <button
            className="pill"
            onClick={() =>
              change((x) => x.variants.push({ ...blank, name: '' }))
            }
          >
            Add variant
          </button>
        </div>
      )}
    </>
  )
}
const templates = {
  categories: { name: '', image: '' },
  testimonials: { name: '', text: '', rating: 5, image: '' },
  coupons: { code: '', percent: 10, minimum: 0, expires: '', active: true },
  policies: { name: '', text: '' },
}
function Collection({
  group,
  s,
  edit,
}: {
  group: keyof typeof templates
  s: Store
  edit: Change
}) {
  type Entry = (typeof templates)[keyof typeof templates]
  return (
    <div className="stack">
      <h2>{group}</h2>
      {s[group].map((row, i) => (
        <section key={i}>
          <Fields
            row={row}
            exclude={['image']}
            on={(v) =>
              edit((store) => {
                if (group === 'categories' && 'name' in v)
                  for (const p of store.products)
                    if (p.category === store.categories[i].name)
                      p.category = v.name || ''
                Object.assign(store[group][i], v)
              })
            }
          />
          {'image' in row && (
            <ImageField
              src={row.image}
              label="Image"
              required={!row.image}
              update={(url) =>
                edit((s) => Object.assign(s[group][i], { image: url }))
              }
            />
          )}
          <Controls
            i={i}
            count={s[group].length}
            action={(to) => edit((s) => move<Entry>(s[group], i, to))}
          />
        </section>
      ))}
      <button
        className="pill"
        onClick={() =>
          edit((s) => (s[group] as Entry[]).push({ ...templates[group] }))
        }
      >
        Add entry
      </button>
    </div>
  )
}
type Run = (action: string, body: object) => void
function Purchase({ o, run }: { o: Order; run: Run }) {
  const [tracking, set] = useState(o.tracking)
  const next = (
    {
      Confirmed: 'Preparing',
      Preparing: 'Shipped',
      Shipped: 'Delivered',
    } as Record<string, string>
  )[o.status]
  return (
    <details>
      <summary>
        {new Date(o.created).toLocaleDateString('en-IN')} · {o.address.name} ·{' '}
        {money(o.quote.total)} · {o.status} · {o.payment}
      </summary>
      <div className="stack mt-4">
        <p>
          Order {o.id}
          <br />
          {o.provider} {o.payment_id}
        </p>
        <p>
          {o.email} · {Object.values(o.address).join(', ')}
        </p>
        {o.quote.items.map((item, i) => (
          <p key={i}>
            {item.quantity} × {item.name} / {item.variant} · {money(item.price)}
          </p>
        ))}
        <p>
          Shipping {money(o.quote.shipping)} · Discount{' '}
          {money(o.quote.discount)} {o.code}
        </p>
        {o.gift && <p>Gift message — {o.gift}</p>}
        {o.tracking && (
          <a className="underline" href={o.tracking}>
            Track parcel
          </a>
        )}
        {next === 'Shipped' && (
          <input
            value={tracking}
            onChange={(e) => set(e.target.value)}
            placeholder="https://… tracking link"
          />
        )}
        <div className="row">
          {next && (
            <button
              className="pill"
              onClick={() => run('order', { id: o.id, status: next, tracking })}
            >
              Mark {next}
            </button>
          )}
          {['Awaiting payment', 'Confirmed', 'Preparing'].includes(
            o.status,
          ) && (
            <button
              onClick={() => {
                if (
                  confirm(
                    'Cancel and release inventory? Refund captured payments separately.',
                  )
                )
                  run('order', { id: o.id, status: 'Cancelled', tracking: '' })
              }}
            >
              Cancel order
            </button>
          )}
          {['Paid', 'Refund requested'].includes(o.payment) && (
            <button
              onClick={() => {
                if (
                  confirm(
                    'Request a full refund of ' +
                      money(o.quote.total) +
                      ' via Razorpay?',
                  )
                )
                  run('refund', { id: o.id })
              }}
            >
              {o.payment === 'Paid'
                ? 'Refund full amount'
                : 'Retry refund request'}
            </button>
          )}
        </div>
      </div>
    </details>
  )
}
function Analytics({ data, run }: { data: Snapshot; run: Run }) {
  const paid = data.orders.filter((o) =>
    ['Paid', 'Refund requested', 'Refund failed'].includes(o.payment),
  )
  const sales = new Map<string, number>()
  paid.forEach((o) =>
    o.quote.items.forEach((it) =>
      sales.set(it.name, (sales.get(it.name) || 0) + it.quantity),
    ),
  )
  const variants = data.content.products.flatMap((p) =>
    p.variants.map((v) => ({
      ...v,
      product: p.name,
      id: p.id,
      image: p.images[0],
    })),
  )
  const stock = variants.filter((v) => !v.madeToOrder)
  return (
    <div className="stack">
      <div className="metrics">
        {[
          [
            'Captured less refunds',
            money(paid.reduce((n, o) => n + o.quote.total, 0)),
          ],
          ['Paid orders', paid.length],
          ['All orders', data.orders.length],
          ['Units in stock', stock.reduce((a, b) => a + b.stock, 0)],
        ].map(([l, v]) => (
          <section key={l}>
            {l}
            <h2>{v}</h2>
          </section>
        ))}
      </div>
      <div className="summary-pair">
        <section>
          <h3>Best sellers by units</h3>
          {sales.size
            ? [...sales.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([name, n]) => (
                  <p key={name}>
                    {name} · {n}
                  </p>
                ))
            : 'No captured sales yet.'}
        </section>
        <section>
          <h3>Low stock</h3>
          {!stock.some((v) => v.stock <= data.content.settings.lowStock) && (
            <p>No low stock alerts.</p>
          )}
          {stock
            .filter((v) => v.stock <= data.content.settings.lowStock)
            .map((v, i) => (
              <p key={i}>
                {v.product} / {v.name} · {v.stock} left
              </p>
            ))}
        </section>
      </div>
      <section className="inventory-table">
        <h3 id="inventory-heading">Inventory</h3>
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-labelledby="inventory-heading"
        >
          <table aria-labelledby="inventory-heading">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Variant</th>
                <th scope="col">Units</th>
                <th scope="col">Unit price</th>
                <th scope="col">Retail value</th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id + '-' + v.name}>
                  <th scope="row">
                    <span>
                      {v.image && <img src={v.image} alt="" loading="lazy" />}
                      <span>
                        {v.product}
                        <small className="compact-value">{v.name}</small>
                      </span>
                    </span>
                  </th>
                  <td>{v.name}</td>
                  <td
                    data-low={
                      !v.madeToOrder &&
                      v.stock <= data.content.settings.lowStock
                    }
                  >
                    {v.madeToOrder ? 'Made to order' : v.stock}
                  </td>
                  <td>{money(v.price)}</td>
                  <td>
                    {v.madeToOrder ? '—' : money(v.price * v.stock)}
                    <small className="compact-value">
                      {money(v.price)} each
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total in stock</th>
                <td></td>
                <td>{stock.reduce((n, v) => n + v.stock, 0)}</td>
                <td></td>
                <td>
                  {money(stock.reduce((n, v) => n + v.stock * v.price, 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      {data.failed.map((f) => (
        <section key={f.id}>
          Delivery failed · {f.event} · {f.order_id} · {f.channel}{' '}
          <button
            className="underline"
            onClick={() => run('retry', { id: f.id })}
          >
            Retry
          </button>
        </section>
      ))}
    </div>
  )
}
function Moderation({ r, run }: { r: Review; run: Run }) {
  const [reply, set] = useState(r.reply)
  return (
    <section className="stack">
      <p>
        {r.name} · {r.product} · {r.rating}/5 ·{' '}
        {r.approved ? 'Visible' : 'Hidden'}
      </p>
      <p>{r.body}</p>
      <textarea
        value={reply}
        onChange={(e) => set(e.target.value)}
        placeholder="Your public reply"
      />
      <div className="row">
        <button
          className="pill"
          onClick={() => run('moderate', { id: r.id, approved: true, reply })}
        >
          Approve and publish reply
        </button>
        <button
          onClick={() => run('moderate', { id: r.id, approved: false, reply })}
        >
          Hide
        </button>
      </div>
    </section>
  )
}
type Asset = { name: string; src: string; used: boolean }
function Media({ dirty }: { dirty: boolean }) {
  const [items, set] = useState<Asset[]>(),
    [note, say] = useState('')
  async function load(remove?: string) {
    try {
      set(await request<Asset[]>('media', { remove }))
      say('')
    } catch (e) {
      say(message(e))
    }
  }
  useEffect(() => {
    load()
  }, [])
  return (
    <>
      <p>
        Uploaded images appear here. Remove photos from their products or
        replace them on the homepage and save before deleting unused files.
      </p>
      <output>{note}</output>
      {items?.length === 0 && <p>No uploads yet.</p>}
      <div className="fields">
        {items?.map((asset) => (
          <section key={asset.name}>
            <img alt="" src={asset.src} className="h-32 object-contain mb-4" />
            {asset.used ? (
              'In use'
            ) : (
              <button
                disabled={dirty}
                onClick={() => {
                  if (confirm('Permanently delete this unused image?'))
                    load(asset.name)
                }}
              >
                Delete unused file
              </button>
            )}
          </section>
        ))}
      </div>
    </>
  )
}
const groups = [
  {
    label: 'Catalogue',
    icon: ShoppingBag,
    links: ['Products', 'Collections', 'Coupons'],
  },
  {
    label: 'Sales & support',
    icon: StoreIcon,
    links: ['Orders', 'Customers', 'Enquiries', 'Reviews'],
  },
  {
    label: 'Website',
    icon: Flower2,
    links: ['Homepage', 'Media', 'Testimonials', 'Settings', 'Policies'],
  },
]
function Navigation({
  tab,
  select,
}: {
  tab: string
  select: (v: string) => void
}) {
  const [expanded, toggle] = useState(false)
  const visit = (name: string) => {
    select(name)
    toggle(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  return (
    <aside className="admin-nav" aria-label="Store management">
      <button
        className="admin-menu"
        aria-expanded={expanded}
        aria-controls="admin-links"
        onClick={() => toggle(!expanded)}
      >
        <Menu />
        {tab}
        <ChevronDown />
      </button>
      <div id="admin-links" data-expanded={expanded}>
        <button
          data-active={tab === 'Overview'}
          onClick={() => visit('Overview')}
        >
          <ChartNoAxesColumn />
          Overview
        </button>
        {groups.map(({ label, icon: Icon, links }) => (
          <details key={label} open>
            <summary>
              <Icon />
              {label}
              <ChevronDown />
            </summary>
            {links.map((name) => (
              <button
                key={name}
                aria-current={tab === name ? 'page' : undefined}
                data-active={tab === name}
                onClick={() => visit(name)}
              >
                {name}
              </button>
            ))}
          </details>
        ))}
      </div>
    </aside>
  )
}
export default function Manager({ initial }: { initial: Snapshot | null }) {
  const [data, set] = useState(initial),
    [tab, select] = useState('Overview'),
    [dirty, changed] = useState(false),
    [busy, wait] = useState(false),
    [note, say] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  async function run(action: string, body: object) {
    if (
      dirty &&
      action !== 'save' &&
      !confirm('Discard unsaved edits and continue?')
    )
      return
    wait(true)
    say('')
    try {
      if (action === 'login' || action === 'logout') {
        await request(action, body)
        location.replace('/admin')
        return
      }
      set(await request<Snapshot>(action, body))
      changed(false)
      say('Updated successfully.')
    } catch (e) {
      say(message(e))
    } finally {
      wait(false)
    }
  }
  if (!data)
    return (
      <main className="centered px-4">
        <form
          className="stack w-full max-w-sm"
          onSubmit={(e) => {
            e.preventDefault()
            run('login', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <h1>Kusuma</h1>
          <label>
            Admin password
            <div className="admin-password-field">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                name="password"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          <button className="pill" disabled={busy}>
            Sign in
          </button>
          <output>{note}</output>
          <a href="/">Back to the store</a>
        </form>
      </main>
    )
  const s = data.content,
    edit: Change = (fn) => {
      set((current) => {
        if (!current) return null
        const content = structuredClone(current.content)
        fn(content)
        return { ...current, content }
      })
      changed(true)
      say('')
    }
  const group = (
    {
      Collections: 'categories',
      Coupons: 'coupons',
      Testimonials: 'testimonials',
      Policies: 'policies',
    } as const
  )[tab as 'Collections' | 'Coupons' | 'Testimonials' | 'Policies']
  return (
    <main className="manager">
      <div className="row manager-header">
        <h1>Kusuma</h1>
        <a href="/" target="_blank">
          View store ↗
        </a>
        <button onClick={() => run('logout', {})}>Sign out</button>
      </div>
      <Navigation tab={tab} select={select} />
      <div className="admin-content">
        <div className="toolbar row">
          <button
            className="pill"
            disabled={!dirty || busy}
            onClick={() => run('save', { version: data.version, content: s })}
          >
            Save changes
          </button>
          <button disabled={busy} onClick={() => run('dashboard', {})}>
            Reload
          </button>
          <output>
            {busy ? 'Working…' : note || (dirty ? 'Unsaved edits' : '')}
          </output>
        </div>
        <fieldset disabled={busy} className="stack" key={tab}>
          {!group && <h2>{tab}</h2>}
          {tab === 'Overview' && <Analytics data={data} run={run} />}
          {tab === 'Products' && <Products s={s} edit={edit} />}
          {tab === 'Media' && <Media dirty={dirty} />}
          {group && <Collection group={group} s={s} edit={edit} />}
          {tab === 'Homepage' && (
            <>
              <Fields
                row={s.home}
                on={(v) => edit((s) => Object.assign(s.home, v))}
              />
              <h3>Photography and decoration</h3>
              <div className="art-grid">
                {Object.entries(s.images).map(([k, url]) => (
                  <ImageField
                    key={k}
                    label={k}
                    src={url}
                    update={(v) =>
                      edit((s) => (s.images[k as keyof Store['images']] = v))
                    }
                  />
                ))}
              </div>
            </>
          )}
          {tab === 'Settings' && (
            <>
              <p>
                Use international digits for phone and WhatsApp, and full HTTPS
                links for social profiles.
              </p>
              <Fields
                row={s.settings}
                on={(v) => edit((s) => Object.assign(s.settings, v))}
              />
            </>
          )}
          {tab === 'Orders' &&
            (data.orders.length
              ? data.orders.map((o) => <Purchase key={o.id} o={o} run={run} />)
              : 'No orders yet.')}
          {tab === 'Customers' && (
            <>
              {data.customers.map((c) => (
                <details key={c.id}>
                  <summary>
                    {c.name} · {c.email}
                  </summary>
                  {c.addresses.map((a, i) => (
                    <p key={i}>{Object.values(a).join(', ')}</p>
                  ))}
                  {data.orders
                    .filter((o) => o.customer === c.id)
                    .map((o) => (
                      <Purchase key={o.id} o={o} run={run} />
                    ))}
                </details>
              ))}
              <h3>Guest orders</h3>
              {data.orders
                .filter((o) => !o.customer)
                .map((o) => (
                  <Purchase key={o.id} o={o} run={run} />
                ))}
              <h3>Newsletter subscribers ({data.subscriptions.length})</h3>
              {data.subscriptions.map((r) => (
                <p key={r.email}>{r.email}</p>
              ))}
            </>
          )}
          {tab === 'Enquiries' &&
            (data.enquiries.length
              ? data.enquiries.map((e) => (
                  <section key={e.id}>
                    <h3>
                      {e.custom ? 'Custom bouquet' : 'Message'} · {e.name}
                    </h3>
                    <a className="underline" href={'mailto:' + e.email}>
                      {e.email}
                    </a>
                    <p className="my-4 whitespace-pre-line">{e.body}</p>
                    <button
                      className="pill"
                      onClick={() => run('resolve', { id: e.id })}
                    >
                      {e.resolved ? 'Reopen' : 'Mark resolved'}
                    </button>
                  </section>
                ))
              : 'No enquiries yet.')}
          {tab === 'Reviews' &&
            (data.reviews.length
              ? data.reviews.map((r) => (
                  <Moderation key={r.id} r={r} run={run} />
                ))
              : 'No reviews yet.')}
        </fieldset>
      </div>
    </main>
  )
}
