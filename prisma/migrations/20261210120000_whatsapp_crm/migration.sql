-- AlterTable
ALTER TABLE `contatos_oficial` ADD COLUMN `etapa_crm` ENUM('nova', 'em_atendimento', 'resolvida', 'sem_interesse', 'saiu') NULL,
    ADD COLUMN `nota_crm` TEXT NULL,
    ADD COLUMN `responsavel_id` VARCHAR(191) NULL,
    ADD COLUMN `ultima_resposta_em` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `tags_crm` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(30) NOT NULL,
    `cor` VARCHAR(20) NOT NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `tags_crm_nome_key`(`nome`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contatos_tags_crm` (
    `contato_id` VARCHAR(191) NOT NULL,
    `tag_id` VARCHAR(191) NOT NULL,

    INDEX `contatos_tags_crm_tag_id_idx`(`tag_id`),
    PRIMARY KEY (`contato_id`, `tag_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `contatos_oficial_etapa_crm_ultima_resposta_em_idx` ON `contatos_oficial`(`etapa_crm`, `ultima_resposta_em`);

-- AddForeignKey
ALTER TABLE `contatos_oficial` ADD CONSTRAINT `contatos_oficial_responsavel_id_fkey` FOREIGN KEY (`responsavel_id`) REFERENCES `usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contatos_tags_crm` ADD CONSTRAINT `contatos_tags_crm_contato_id_fkey` FOREIGN KEY (`contato_id`) REFERENCES `contatos_oficial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contatos_tags_crm` ADD CONSTRAINT `contatos_tags_crm_tag_id_fkey` FOREIGN KEY (`tag_id`) REFERENCES `tags_crm`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Preenchimento: quem já respondeu entra no quadro (descadastrados em "saiu").
UPDATE `contatos_oficial` c
SET `ultima_resposta_em` = (SELECT MAX(r.`recebida_em`) FROM `respostas_oficial` r WHERE r.`contato_id` = c.`id`),
    `etapa_crm` = IF(c.`descadastrado_em` IS NOT NULL, 'saiu', 'nova')
WHERE EXISTS (SELECT 1 FROM `respostas_oficial` r WHERE r.`contato_id` = c.`id`);
