import { createClient } from '@supabase/supabase-js'
import { developmentAuth } from './development'
import { supabaseAuth } from './supabase'

export * from './types'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

// "implicit" lets someone open the link in the email on another device than the one they asked on.
export const auth =
  url && key
    ? supabaseAuth(createClient(url, key, { auth: { flowType: 'implicit' } }))
    : developmentAuth()
