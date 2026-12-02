/**
 * ===========================================================================
 *  HOW A PUSH SOUNDS, AND WHICH ANDROID CHANNEL IT LANDS IN (r79)
 * ===========================================================================
 * One place for both, read by the sender (lib/push/sender.ts fcmMessage)
 * and by the app that makes the channels (lib/push/client.ts), so the
 * channel a push names is always one the phone has.
 *
 * THE SOUND. A sale asked for "cash", which went out as aps sound
 * "cash.wav" on iOS and sound "cash" on Android. Neither app has that file
 * (nothing under ios/App/App or android/app/src/main/res/raw), so a sale
 * relied on each system's fallback for a missing sound. Every push now plays
 * the system's own sound ("default") unless its file is listed in
 * BUNDLED_SOUNDS, which is only true once an app release carries it:
 *
 *   iOS      ios/App/App/<name>.caf (or .wav), in the App target's
 *            Copy Bundle Resources
 *   Android  android/app/src/main/res/raw/<name>.wav, and a channel that
 *            names it (Android 8 and later play the channel's sound, never
 *            the message's)
 *
 * THE CHANNELS (Android 8 and later). A channel's sound and importance are
 * fixed once it exists, and after that only the person changes them, so each
 * is made right the first time:
 *
 *   sales    a sale, a tip, a free order: importance high (banner, sound,
 *            vibration), the system sound
 *   default  everything else, as before: importance high, the system sound
 *
 * Pure, with no imports, for tests/native-push-r79.test.ts.
 */

/** Sounds an app release has bundled. Empty: no sound file is in either native project yet. */
export const BUNDLED_SOUNDS: ReadonlySet<string> = new Set<string>()

export const SALES_CHANNEL = "sales"
export const DEFAULT_CHANNEL = "default"

/** The channels the app makes on every launch, in the plugin's own shape (PushNotifications.createChannel). */
export interface AndroidChannel {
  id: string
  name: string
  description: string
  /** 4 is IMPORTANCE_HIGH: a banner over the screen and the sound. */
  importance: 1 | 2 | 3 | 4 | 5
  /** 0 private: on a locked screen it says Storelib, not the sale. */
  visibility: -1 | 0 | 1
  vibration: boolean
  lights: boolean
}

export const ANDROID_CHANNELS: readonly AndroidChannel[] = [
  { id: SALES_CHANNEL, name: "Sales", description: "Each sale, tip and order, the moment it happens.", importance: 4, visibility: 0, vibration: true, lights: true },
  { id: DEFAULT_CHANNEL, name: "Notifications", description: "Payouts, messages and your communities.", importance: 4, visibility: 0, vibration: true, lights: false },
]

type ChannelMaker = { createChannel: (channel: AndroidChannel) => Promise<void> }

/**
 * Makes every channel a push can name, each on its own, so one refused never
 * stops the next (lib/push/client.ts, every launch on Android). Making a
 * channel that exists keeps whatever the person set for it.
 */
export async function makeAndroidChannels(plugin: ChannelMaker): Promise<string[]> {
  const made: string[] = []
  for (const channel of ANDROID_CHANNELS) {
    await plugin
      .createChannel({ ...channel })
      .then(() => void made.push(channel.id))
      .catch((err: unknown) => console.error(`[push] channel ${channel.id} not made:`, err instanceof Error ? err.message : err))
  }
  return made
}

/** The sound a push names: a bundled one by its name, anything else the system's own. */
export function pushSound(requested: string | null | undefined): string {
  const name = typeof requested === "string" ? requested.trim() : ""
  return name && name !== "default" && BUNDLED_SOUNDS.has(name) ? name : "default"
}

/** aps.sound on iOS: "default", or the bundled file's name. */
export function apnsSound(requested: string | null | undefined): string {
  const name = pushSound(requested)
  return name === "default" ? "default" : `${name}.caf`
}

/** Whether a push is about money coming in: a sale, a tip, a free order. */
export function isSalePush(data: Record<string, string> | undefined): boolean {
  if (!data) return false
  if (data.type === "sale") return true
  return data.type === "notification" && (data.kind === "sale" || data.kind === "tip")
}

/** The Android channel a push names. */
export function channelFor(data: Record<string, string> | undefined): string {
  return isSalePush(data) ? SALES_CHANNEL : DEFAULT_CHANNEL
}
