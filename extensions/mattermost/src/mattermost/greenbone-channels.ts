export const adminChannel = "13uapnugmtri5m7boqiu9mrn8o";
export const forbiddenChannel = "ct6iprafcbdwix5zcmxkamr1ww";

export function assertAllowedDestination(channelId: string | null | undefined): void {
  if (!channelId?.trim() || channelId.trim() === forbiddenChannel) {
    throw new Error("Mattermost destination missing or permanently forbidden by operator policy");
  }
}
