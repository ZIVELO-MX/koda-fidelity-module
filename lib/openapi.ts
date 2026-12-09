import swaggerJsdoc from "swagger-jsdoc"

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.1.0",
    info: {
      title: "Koda Fidelity API",
      version: "1.0.0",
      description:
        "API for the Koda POS loyalty module. Manages loyalty cards, customers, stamps, and digital passes for Apple Wallet and Google Wallet.",
      contact: {
        name: "Koda Fidelity",
        url: "https://fidelity.zivelo.dev",
        email: "contacto@zivelo.dev",
      },
    },
    servers: [
      {
        url: "https://fidelity.zivelo.dev",
        description: "Production",
      },
      {
        url: "http://localhost:3000",
        description: "Development",
      },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "sb-auth-token",
          description:
            "Authentication through the Supabase session cookie for protected business routes.",
        },
      },
      schemas: {
        BusinessPublic: {
          type: "object",
          required: ["name", "brandColor", "logoUrl", "iconName"],
          properties: {
            name: { type: "string" }, brandColor: { type: "string" }, logoUrl: { type: "string", nullable: true },
            iconName: { type: "string", nullable: true }, website: { type: "string", nullable: true }, instagram: { type: "string", nullable: true },
          },
        },
        CardSummary: {
          type: "object",
          required: ["id", "name", "reward", "stampsRequired", "isActive"],
          properties: {
            id: { type: "string" }, name: { type: "string" }, reward: { type: "string" }, stampsRequired: { type: "integer" },
            isActive: { type: "boolean" }, status: { type: "string", enum: ["DRAFT", "ACTIVE", "LOCKED_BY_PLAN", "ARCHIVED"] },
            brandColor: { type: "string" }, textColor: { type: "string", enum: ["AUTO", "DARK", "LIGHT"], default: "LIGHT" },
            iconName: { type: "string", nullable: true }, stampIconName: { type: "string", nullable: true },
            expiresAt: { type: "string", format: "date-time", nullable: true }, customers: { type: "integer" }, totalStamps: { type: "integer" },
          },
        },
        AccountContext: {
          type: "object",
          required: ["user", "business"],
          properties: { user: { type: "object" }, business: { $ref: "#/components/schemas/BusinessPublic" }, onboardingStatus: { type: "string" }, plan: { type: "string", enum: ["LITE", "PRO"] } },
        },
        ApiErrorBody: {
          type: "object",
          required: ["error", "code", "action", "requestId", "retryable"],
          properties: { error: { type: "string" }, code: { type: "string" }, action: { type: "string" }, requestId: { type: "string" }, retryable: { type: "boolean" } },
        },
        Business: {
          type: "object",
          properties: {
            id: { type: "string", description: "Unique business ID" },
            name: { type: "string", description: "Business name" },
            email: {
              type: "string",
              format: "email",
              description: "Business email linked to Supabase Auth",
            },
            brandColor: {
              type: "string",
              description: "Brand color in hexadecimal format",
              example: "#ff6b35",
            },
            logoUrl: {
              type: "string",
              nullable: true,
              description: "Logo URL",
            },
            avatarUrl: {
              type: "string",
              nullable: true,
              description: "Fresh signed URL for the private business avatar",
            },
            createdAt: {
              type: "string",
              format: "date-time",
            },
            updatedAt: {
              type: "string",
              format: "date-time",
            },
          },
        },
        LoyaltyCard: {
          type: "object",
          properties: {
            id: { type: "string" },
            businessId: { type: "string" },
            name: { type: "string", description: "Card name" },
            description: {
              type: "string",
              nullable: true,
              description: "Description",
            },
            reward: { type: "string", description: "Reward on completion" },
            stampsRequired: {
              type: "integer",
              description: "Stamps required to redeem",
              example: 10,
            },
            brandColor: { type: "string", example: "#ff6b35" },
            textColor: { type: "string", enum: ["AUTO", "DARK", "LIGHT"], default: "LIGHT" },
            iconName: { type: "string", nullable: true },
            stampIconName: { type: "string", nullable: true },
            expiresAt: {
              type: "string",
              format: "date-time",
              nullable: true,
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
        },
        LoyaltyCardWithStats: {
          type: "object",
          allOf: [
            { $ref: "#/components/schemas/LoyaltyCard" },
            {
              type: "object",
              properties: {
                customers: {
                  type: "integer",
                  description: "Customer count",
                },
                totalStamps: {
                  type: "integer",
                  description: "Total accumulated stamps",
                },
              },
            },
          ],
        },
        Customer: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            email: { type: "string", nullable: true },
            cardId: { type: "string" },
            stamps: { type: "integer" },
            applePassId: { type: "string", nullable: true },
            googlePassId: { type: "string", nullable: true },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            card: {
              $ref: "#/components/schemas/LoyaltyCard",
              description: "Associated card",
            },
          },
        },
        DashboardStats: {
          type: "object",
          properties: {
            activeCards: { type: "integer" },
            totalCustomers: { type: "integer" },
            stampsGiven: { type: "integer" },
            redemptions: { type: "integer" },
            recentActivity: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  type: { type: "string", enum: ["stamp", "redeem"] },
                  customerName: { type: "string" },
                  cardName: { type: "string" },
                  createdAt: { type: "string", format: "date-time" },
                },
              },
            },
            cards: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  name: { type: "string" },
                  reward: { type: "string" },
                  stampsRequired: { type: "integer" },
                  brandColor: { type: "string" },
                  customers: { type: "integer" },
                  stampsGiven: { type: "integer" },
                },
              },
            },
          },
        },
        DashboardStatsV2: {
          type: "object",
          required: ["period", "totals", "frequentCustomers", "daily", "weeklyNewCustomers", "topCards"],
          description: "customers, visits, retention, rewardEffect y toRecover solo vienen para el rol admin.",
          properties: {
            period: { type: "object", properties: { from: { type: "string", format: "date-time" }, to: { type: "string", format: "date-time" }, timezone: { type: "string" } } },
            totals: { type: "object", properties: { activeCards: { type: "integer" }, activeCustomers: { type: "integer" }, stamps: { type: "integer" }, redemptions: { type: "integer" }, completedCycles: { type: "integer" }, redemptionRate: { type: "number", nullable: true } } },
            previousPeriod: { type: "object", properties: { from: { type: "string", format: "date-time" }, to: { type: "string", format: "date-time" } } },
            previousTotals: { type: "object", properties: { stamps: { type: "integer" }, redemptions: { type: "integer" }, completedCycles: { type: "integer" } } },
            customers: { type: "object", properties: { registered: { type: "integer" }, registeredAtStart: { type: "integer" }, newInPeriod: { type: "integer" }, withActiveMembership: { type: "integer" }, withVisits: { type: "integer" }, withVisitsPrevious: { type: "integer" } } },
            visits: { type: "object", properties: { total: { type: "integer" }, previous: { type: "integer" }, interval: { type: "object", properties: { days: { type: "number", nullable: true }, sample: { type: "integer" } } }, previousInterval: { type: "object", properties: { days: { type: "number", nullable: true }, sample: { type: "integer" } } } } },
            retention: { type: "object", properties: { cohort: { type: "integer" }, returned: { type: "integer" }, rate: { type: "number", nullable: true } } },
            rewardEffect: { type: "object", properties: { near: { type: "object", properties: { days: { type: "number", nullable: true }, sample: { type: "integer" } } }, rest: { type: "object", properties: { days: { type: "number", nullable: true }, sample: { type: "integer" } } }, visible: { type: "boolean" } } },
            toRecover: { type: "array", maxItems: 20, items: { type: "object", properties: { name: { type: "string" }, card: { type: "string" }, daysAway: { type: "integer" }, missing: { type: "integer" } } } },
            frequentCustomers: { type: "array", maxItems: 5, items: { type: "object", properties: { name: { type: "string" }, cards: { type: "string" }, visits: { type: "integer" } } } },
            daily: { type: "array", items: { type: "object" } },
            weeklyNewCustomers: { type: "array", items: { type: "object" } },
            topCards: { type: "array", items: { type: "object" } },
          },
        },
        SubscriptionRequest: {
          type: "object",
          required: ["ticketNumber", "plan", "billingInterval", "status", "businessName", "contactEmail", "createdAt"],
          properties: {
            ticketNumber: { type: "string", pattern: "^KF-[0-9A-F]{16}$" },
            plan: { type: "string", enum: ["LITE", "PRO"] },
            billingInterval: { type: "string", enum: ["MONTHLY", "ANNUAL"] },
            status: { type: "string", enum: ["PENDING", "COMPLETED"] },
            businessName: { type: "string" },
            contactEmail: { type: "string", format: "email" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        SubscriptionRequestResponse: {
          type: "object",
          required: ["request"],
          properties: { request: { oneOf: [{ $ref: "#/components/schemas/SubscriptionRequest" }, { type: "null" }] } },
        },
        ApiError: {
          type: "object",
          required: ["error", "code", "action", "requestId", "retryable"],
          properties: { error: { type: "string" }, code: { type: "string" }, action: { type: "string" }, requestId: { type: "string", format: "uuid" }, retryable: { type: "boolean" } },
        },
        Error: {
          type: "object",
          properties: {
            error: { type: "string", description: "Error message" },
          },
        },
      },
    },
  },
  apis: ["./app/api/**/route.ts"],
}

export function getOpenApiSpec(): Record<string, unknown> {
  return swaggerJsdoc(options) as Record<string, unknown>
}
