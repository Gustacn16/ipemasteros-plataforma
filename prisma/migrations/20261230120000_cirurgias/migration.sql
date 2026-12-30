-- CreateTable
CREATE TABLE `datas_cirurgia` (
    `id` VARCHAR(191) NOT NULL,
    `dia` DATE NOT NULL,
    `descricao` VARCHAR(80) NOT NULL,
    `vagas` INTEGER NOT NULL DEFAULT 2,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `datas_cirurgia_dia_key`(`dia`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cirurgias` (
    `id` VARCHAR(191) NOT NULL,
    `venda_id` VARCHAR(191) NOT NULL,
    `data_id` VARCHAR(191) NULL,
    `entrada_paga` BOOLEAN NULL,
    `contrato_assinado` BOOLEAN NOT NULL DEFAULT false,
    `exames_sangue` BOOLEAN NOT NULL DEFAULT false,
    `risco_cirurgico` BOOLEAN NOT NULL DEFAULT false,
    `consulta_presencial` BOOLEAN NOT NULL DEFAULT false,
    `lancado_amigo` BOOLEAN NOT NULL DEFAULT false,
    `valor_recebido` DECIMAL(12, 2) NULL,
    `realizada_em` DATETIME(3) NULL,
    `criado_em` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `atualizado_em` DATETIME(3) NOT NULL,

    UNIQUE INDEX `cirurgias_venda_id_key`(`venda_id`),
    INDEX `cirurgias_data_id_idx`(`data_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `cirurgias` ADD CONSTRAINT `cirurgias_venda_id_fkey` FOREIGN KEY (`venda_id`) REFERENCES `vendas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cirurgias` ADD CONSTRAINT `cirurgias_data_id_fkey` FOREIGN KEY (`data_id`) REFERENCES `datas_cirurgia`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Carga das 12 datas do protótipo do módulo (sem dados pessoais). Depois se editam na tela.
INSERT IGNORE INTO `datas_cirurgia` (`id`, `dia`, `descricao`, `vagas`, `atualizado_em`) VALUES
  ('cirurgia_2027_01_23', '2027-01-23', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_01_24', '2027-01-24', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_02_13', '2027-02-13', 'Cíclica, barba', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_02_20', '2027-02-20', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_02_21', '2027-02-21', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_02_28', '2027-02-28', 'Turma 5', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_03_07', '2027-03-07', 'Cíclica', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_03_20', '2027-03-20', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_03_21', '2027-03-21', 'Turma 4', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_03_27', '2027-03-27', 'Turma 5', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_03_28', '2027-03-28', 'Turma 5', 2, CURRENT_TIMESTAMP(3)),
  ('cirurgia_2027_04_24', '2027-04-24', 'Turma 4', 2, CURRENT_TIMESTAMP(3));
