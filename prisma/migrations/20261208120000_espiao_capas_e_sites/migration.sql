-- AlterTable
ALTER TABLE `paginas_concorrentes` ADD COLUMN `automatica` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `capas_midias_concorrentes` (
    `midia_id` VARCHAR(191) NOT NULL,
    `dados` MEDIUMBLOB NOT NULL,
    `tipo` VARCHAR(20) NOT NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`midia_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `capas_midias_concorrentes` ADD CONSTRAINT `capas_midias_concorrentes_midia_id_fkey` FOREIGN KEY (`midia_id`) REFERENCES `midias_concorrentes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

