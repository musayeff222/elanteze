# Phone variant maintenance

The phone form uses backend/src/services/attributes.ts for existing profiles and phoneVariants.json for the additional profiles. Each JSON row contains brand, original model key, introduction year, allowed [internal storage, physical RAM] pairs and a list of finishes. Preserve the keys used by existing ads. The test fixture modelNames.ts protects coverage of the former name-only entries.

The model keys can combine multiple markets. The year is the announcement year or the year of the regional release. A colour can be offered in only some regions. The dataset records finishes by model. It cannot certify colour availability for an individual capacity or regional SKU. Simulated RAM and SD cards are excluded. Never derive combinations by multiplying storage and RAM lists.

## Reference material

- [GSMArena data in KhalSCI/GSMARENA_Scraper](https://github.com/KhalSCI/GSMARENA_Scraper/blob/main/phone_scraper/data/data_final_final.csv) provides the majority of the factual specifications. Only matching models and relevant attributes were used.
- [Additional device data](https://github.com/lihongvst/gsmarena-scraper2/tree/main/data) and [bytecharts device specifications](https://github.com/bytecharts/device_specs_gsmarena) supplement newer models, Apple RAM and regional variants.
- [HONOR 400](https://www.honor.com/global/phones/honor-400/), [Nothing Phone (3a) Pro](https://in.nothing.tech/products/phone-3a-pro), [Huawei support](https://consumer.huawei.com/cn/support/content/zh-cn15997800/). Additional manufacturer references are in attributes.ts.
- Naming conventions include Samsung Galaxy S3 (I9300), S4 (I9500), S4 mini (I9190), J3 (2016), Huawei nova 2i (Mate 10 Lite), Redmi 6 Pro (Mi A2 Lite), Poco F1 (Pocophone F1), and Galaxy S21 and S22 families with 5G. For Redmi Note 12 through 14, separate 4G and 5G entries use the unqualified key for 4G where available.

Validate region-specific changes against the manufacturer's published specs before editing. Preserve deliberate overrides in saved admin profiles. Run the API tests against a disposable PostgreSQL database after any changes.
