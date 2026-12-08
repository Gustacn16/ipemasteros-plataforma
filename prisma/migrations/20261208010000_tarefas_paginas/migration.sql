-- CreateTable
CREATE TABLE `paginas_tarefas` (
    `id` VARCHAR(191) NOT NULL,
    `espaco_id` VARCHAR(191) NOT NULL,
    `pai_id` VARCHAR(191) NULL,
    `titulo` VARCHAR(120) NOT NULL DEFAULT 'Sem título',
    `conteudo` JSON NULL,
    `lista_id` VARCHAR(191) NULL,
    `ordem` DECIMAL(20, 10) NOT NULL,
    `versao` INTEGER NOT NULL DEFAULT 1,
    `criado_por_id` VARCHAR(191) NOT NULL,
    `excluido_em` DATETIME(3) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    INDEX `paginas_tarefas_espaco_id_idx`(`espaco_id`),
    INDEX `paginas_tarefas_pai_id_idx`(`pai_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `paginas_tarefas` ADD CONSTRAINT `paginas_tarefas_espaco_id_fkey` FOREIGN KEY (`espaco_id`) REFERENCES `espacos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `paginas_tarefas` ADD CONSTRAINT `paginas_tarefas_pai_id_fkey` FOREIGN KEY (`pai_id`) REFERENCES `paginas_tarefas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `paginas_tarefas` ADD CONSTRAINT `paginas_tarefas_lista_id_fkey` FOREIGN KEY (`lista_id`) REFERENCES `listas`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `paginas_tarefas` ADD CONSTRAINT `paginas_tarefas_criado_por_id_fkey` FOREIGN KEY (`criado_por_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

