-- CreateTable
CREATE TABLE `comentarios_tarefas` (
    `id` VARCHAR(191) NOT NULL,
    `tarefa_id` VARCHAR(191) NOT NULL,
    `autor_id` VARCHAR(191) NOT NULL,
    `texto` TEXT NOT NULL,
    `editado_em` DATETIME(3) NULL,
    `excluido_em` DATETIME(3) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `comentarios_tarefas_tarefa_id_criado_em_idx`(`tarefa_id`, `criado_em`),
    INDEX `comentarios_tarefas_autor_id_idx`(`autor_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `mencoes_comentarios` (
    `comentario_id` VARCHAR(191) NOT NULL,
    `usuario_id` VARCHAR(191) NOT NULL,
    `lida_em` DATETIME(3) NULL,

    INDEX `mencoes_comentarios_usuario_id_lida_em_idx`(`usuario_id`, `lida_em`),
    PRIMARY KEY (`comentario_id`, `usuario_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `comentarios_tarefas` ADD CONSTRAINT `comentarios_tarefas_tarefa_id_fkey` FOREIGN KEY (`tarefa_id`) REFERENCES `tarefas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `comentarios_tarefas` ADD CONSTRAINT `comentarios_tarefas_autor_id_fkey` FOREIGN KEY (`autor_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mencoes_comentarios` ADD CONSTRAINT `mencoes_comentarios_comentario_id_fkey` FOREIGN KEY (`comentario_id`) REFERENCES `comentarios_tarefas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `mencoes_comentarios` ADD CONSTRAINT `mencoes_comentarios_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

