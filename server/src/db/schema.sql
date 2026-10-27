-- Database Schema for Car Specification Management System
PRAGMA foreign_keys = ON;

-- 1. Vehicle Models
CREATE TABLE IF NOT EXISTS vehicle_models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_code TEXT NOT NULL,
    model_code TEXT NOT NULL,
    model_year TEXT NOT NULL,
    katashiki TEXT,
    sfx_code TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(material_code, model_code, model_year, katashiki, sfx_code)
);

CREATE INDEX IF NOT EXISTS idx_vehicle_models_lookup 
ON vehicle_models(model_code, model_year);

CREATE INDEX IF NOT EXISTS idx_vehicle_models_material 
ON vehicle_models(material_code);

-- 2. Technical Data (Imported Raw Options)
CREATE TABLE IF NOT EXISTS technical_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_model_id INTEGER NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
    option_code TEXT NOT NULL,
    option_value TEXT NOT NULL,
    import_batch_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(vehicle_model_id, option_code, option_value)
);

CREATE INDEX IF NOT EXISTS idx_technical_data_vehicle 
ON technical_data(vehicle_model_id);

-- 3. Specification Dictionary (Reusable across vehicles with same 4-field key)
CREATE TABLE IF NOT EXISTS specification_dictionary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    model_code TEXT NOT NULL,
    model_year TEXT NOT NULL,
    option_code TEXT NOT NULL,
    option_value TEXT NOT NULL,
    customer_description TEXT NOT NULL,
    option_type TEXT NOT NULL CHECK(option_type IN ('Exterior', 'Interior', 'N/A')) DEFAULT 'N/A',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(model_code, model_year, option_code, option_value)
);

CREATE INDEX IF NOT EXISTS idx_dictionary_4key 
ON specification_dictionary(model_code, model_year, option_code, option_value);

-- 4. Model Specifications (Vehicle-specific saved customer specifications)
CREATE TABLE IF NOT EXISTS model_specifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_model_id INTEGER NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
    option_code TEXT NOT NULL,
    option_value TEXT NOT NULL,
    customer_description TEXT NOT NULL,
    option_type TEXT NOT NULL CHECK(option_type IN ('Exterior', 'Interior', 'N/A')) DEFAULT 'N/A',
    source TEXT DEFAULT 'dictionary',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(vehicle_model_id, option_code, option_value)
);

CREATE INDEX IF NOT EXISTS idx_model_specs_vehicle 
ON model_specifications(vehicle_model_id);

-- 5. Vehicle Colour Variants
CREATE TABLE IF NOT EXISTS vehicle_color_variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_model_id INTEGER NOT NULL REFERENCES vehicle_models(id) ON DELETE CASCADE,
    color_name TEXT NOT NULL,
    image_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size INTEGER,
    mime_type TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(vehicle_model_id, color_name)
);

CREATE INDEX IF NOT EXISTS idx_color_variants_order 
ON vehicle_color_variants(vehicle_model_id, display_order ASC);

-- 6. Import History
CREATE TABLE IF NOT EXISTS import_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    file_size INTEGER,
    status TEXT NOT NULL CHECK(status IN ('SUCCESS', 'PARTIAL', 'FAILED')),
    total_rows INTEGER DEFAULT 0,
    imported_records INTEGER DEFAULT 0,
    error_count INTEGER DEFAULT 0,
    errors_json TEXT,
    worksheet_name TEXT,
    imported_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 7. PDF Generation History
CREATE TABLE IF NOT EXISTS pdf_generation_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_model_id INTEGER REFERENCES vehicle_models(id) ON DELETE SET NULL,
    filename TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    included_images INTEGER DEFAULT 0,
    selected_colors_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
