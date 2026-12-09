-- AlterTable
ALTER TABLE `configuracoes_whatsapp` ADD COLUMN `estado_oficial` JSON NULL,
    ADD COLUMN `limite_oficial_micro_usd` INTEGER NOT NULL DEFAULT 50000000,
    ADD COLUMN `modelos_sincronizados_em` DATETIME(3) NULL,
    ADD COLUMN `preco_marketing_micro_usd` INTEGER NOT NULL DEFAULT 62500,
    ADD COLUMN `preco_utilidade_micro_usd` INTEGER NOT NULL DEFAULT 6800;

-- CreateTable
CREATE TABLE `midias_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `nome` CHAR(32) NOT NULL,
    `tipo` VARCHAR(40) NOT NULL,
    `tamanho` INTEGER NOT NULL,
    `dados` MEDIUMBLOB NOT NULL,
    `handle_exemplo` VARCHAR(255) NULL,
    `criado_por_id` VARCHAR(191) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `midias_oficial_nome_key`(`nome`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `modelos_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(512) NOT NULL,
    `categoria` ENUM('utilidade', 'marketing') NOT NULL,
    `cabecalho` ENUM('nenhum', 'texto', 'imagem', 'video') NOT NULL DEFAULT 'nenhum',
    `cabecalho_texto` VARCHAR(60) NULL,
    `midia_id` VARCHAR(191) NULL,
    `corpo` TEXT NOT NULL,
    `exemplos` JSON NOT NULL,
    `rodape` VARCHAR(60) NULL,
    `botoes` JSON NOT NULL,
    `situacao` ENUM('rascunho', 'em_analise', 'aprovado', 'recusado', 'pausado', 'desativado') NOT NULL DEFAULT 'rascunho',
    `motivo` VARCHAR(255) NULL,
    `meta_id` VARCHAR(64) NULL,
    `sugestao` BOOLEAN NOT NULL DEFAULT false,
    `enviado_para_aprovacao_em` DATETIME(3) NULL,
    `criado_por_id` VARCHAR(191) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `modelos_oficial_nome_key`(`nome`),
    UNIQUE INDEX `modelos_oficial_meta_id_key`(`meta_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contatos_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `telefone` VARCHAR(15) NOT NULL,
    `nome` VARCHAR(150) NOT NULL,
    `origem` ENUM('aluno', 'venda', 'manual') NOT NULL,
    `aluno_id` VARCHAR(191) NULL,
    `consentimento_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `consentimento_marketing` BOOLEAN NOT NULL DEFAULT false,
    `descadastrado_em` DATETIME(3) NULL,
    `motivo_descadastro` VARCHAR(60) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `contatos_oficial_telefone_key`(`telefone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `disparos_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(120) NOT NULL,
    `modelo_id` VARCHAR(191) NOT NULL,
    `publico` JSON NOT NULL,
    `variaveis` JSON NOT NULL,
    `agendado_para` DATETIME(3) NOT NULL,
    `situacao` ENUM('rascunho', 'aprovado', 'enviando', 'concluido', 'cancelado') NOT NULL DEFAULT 'rascunho',
    `custo_estimado_micro_usd` INTEGER NOT NULL DEFAULT 0,
    `aprovado_por_id` VARCHAR(191) NULL,
    `aprovado_em` DATETIME(3) NULL,
    `criado_por_id` VARCHAR(191) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    INDEX `disparos_oficial_situacao_agendado_para_idx`(`situacao`, `agendado_para`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `envios_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `disparo_id` VARCHAR(191) NOT NULL,
    `contato_id` VARCHAR(191) NOT NULL,
    `parametros` JSON NOT NULL,
    `wamid` VARCHAR(128) NULL,
    `situacao` ENUM('pendente', 'enviando', 'enviado', 'entregue', 'lido', 'falhou', 'cancelado') NOT NULL DEFAULT 'pendente',
    `erro` VARCHAR(255) NULL,
    `custo_micro_usd` INTEGER NOT NULL DEFAULT 0,
    `tentativas` INTEGER NOT NULL DEFAULT 0,
    `enviado_em` DATETIME(3) NULL,
    `entregue_em` DATETIME(3) NULL,
    `lido_em` DATETIME(3) NULL,
    `atualizado_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `envios_oficial_wamid_key`(`wamid`),
    INDEX `envios_oficial_situacao_idx`(`situacao`),
    INDEX `envios_oficial_enviado_em_idx`(`enviado_em`),
    UNIQUE INDEX `envios_oficial_disparo_id_contato_id_key`(`disparo_id`, `contato_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `respostas_oficial` (
    `id` VARCHAR(191) NOT NULL,
    `wamid` VARCHAR(128) NOT NULL,
    `contato_id` VARCHAR(191) NULL,
    `envio_id` VARCHAR(191) NULL,
    `texto` TEXT NOT NULL,
    `descadastrou` BOOLEAN NOT NULL DEFAULT false,
    `recebida_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `respostas_oficial_wamid_key`(`wamid`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `modelos_oficial` ADD CONSTRAINT `modelos_oficial_midia_id_fkey` FOREIGN KEY (`midia_id`) REFERENCES `midias_oficial`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contatos_oficial` ADD CONSTRAINT `contatos_oficial_aluno_id_fkey` FOREIGN KEY (`aluno_id`) REFERENCES `alunos`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `disparos_oficial` ADD CONSTRAINT `disparos_oficial_modelo_id_fkey` FOREIGN KEY (`modelo_id`) REFERENCES `modelos_oficial`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `envios_oficial` ADD CONSTRAINT `envios_oficial_disparo_id_fkey` FOREIGN KEY (`disparo_id`) REFERENCES `disparos_oficial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `envios_oficial` ADD CONSTRAINT `envios_oficial_contato_id_fkey` FOREIGN KEY (`contato_id`) REFERENCES `contatos_oficial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `respostas_oficial` ADD CONSTRAINT `respostas_oficial_contato_id_fkey` FOREIGN KEY (`contato_id`) REFERENCES `contatos_oficial`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `respostas_oficial` ADD CONSTRAINT `respostas_oficial_envio_id_fkey` FOREIGN KEY (`envio_id`) REFERENCES `envios_oficial`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

