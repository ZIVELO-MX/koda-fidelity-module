import { createClient } from "./supabase-server"

export const authService = {
  async signIn(email: string, password: string) {
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  },

  async signOut() {
    const supabase = await createClient()
    await supabase.auth.signOut()
  },

  async sendPasswordResetEmail(email: string, options?: { redirectTo?: string }) {
    const supabase = await createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: options?.redirectTo,
    })
    if (error) throw error
  },
}
