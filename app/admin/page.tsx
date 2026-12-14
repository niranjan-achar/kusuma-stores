import { admin } from '@/lib/security'
import { dashboard } from '@/lib/admin'
import Manager from './Manager'
import './admin.css'
export const metadata = {
  title: 'Kusuma | Store management',
  robots: { index: false, follow: false },
}
export default async function Admin() {
  const signedIn = await admin()
  return (
    <Manager
      initial={signedIn ? JSON.parse(JSON.stringify(await dashboard())) : null}
    />
  )
}
