import {createService} from '../../../lib/api.js'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const handle=createService(process.env)
export {handle as GET,handle as POST}
