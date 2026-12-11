-- CreateTable
CREATE TABLE "nutrient_lookup_uses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nutrient_lookup_uses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nutrient_lookup_uses_user_id_created_at_idx" ON "nutrient_lookup_uses"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "nutrient_lookup_uses" ADD CONSTRAINT "nutrient_lookup_uses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
