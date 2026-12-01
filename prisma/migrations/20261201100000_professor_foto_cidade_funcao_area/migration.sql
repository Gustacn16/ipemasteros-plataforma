-- AlterTable
ALTER TABLE `professores` ADD COLUMN `area` VARCHAR(80) NULL,
    ADD COLUMN `cidade` VARCHAR(80) NULL,
    ADD COLUMN `foto_atualizada_em` DATETIME(3) NULL,
    ADD COLUMN `funcao` ENUM('professor', 'coordenador') NOT NULL DEFAULT 'professor';

-- CreateTable
CREATE TABLE `fotos_professores` (
    `professor_id` VARCHAR(191) NOT NULL,
    `dados` MEDIUMBLOB NOT NULL,
    `tipo` VARCHAR(20) NOT NULL,
    `atualizado_em` DATETIME(3) NOT NULL,

    PRIMARY KEY (`professor_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `fotos_professores` ADD CONSTRAINT `fotos_professores_professor_id_fkey` FOREIGN KEY (`professor_id`) REFERENCES `professores`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

