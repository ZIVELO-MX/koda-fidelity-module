export function withCurrentCycleMilestoneClaims<
  T extends {
    milestoneClaims: Array<{ createdAt: Date }>
    stampsLog: Array<{ createdAt: Date }>
  },
>(customer: T) {
  const { stampsLog, ...customerData } = customer
  const lastRedeemedAt = stampsLog[0]?.createdAt

  return {
    ...customerData,
    milestoneClaims: lastRedeemedAt
      ? customer.milestoneClaims.filter((claim) => claim.createdAt > lastRedeemedAt)
      : customer.milestoneClaims,
  }
}
