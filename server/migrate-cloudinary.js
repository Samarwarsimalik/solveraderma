
import mongoose from 'mongoose';

import {
    Media,
    Review
} from './models.js';

import {
    cloudConfig,
    uploadCloud,
    cloudBytes
} from './cloudinary.js';

import {
    digest,
    cloudMediaId
} from './media-storage.js';

import {
    decodeReviewPhoto,
    saveReviewPhoto
} from './review-media.js';

// Validate migration command
const args = process.argv.slice(2);

if (
    args.length !== 1 ||
    !['--dry-run', '--apply'].includes(args[0])
) {
    throw new Error('Choose --dry-run or --apply.');
}

const apply = args[0] === '--apply';

// MongoDB configuration
if (!process.env.MONGO_URI) {
    throw new Error('Set MONGO_URI first.');
}

// Validate Cloudinary configuration
if (apply) {
    cloudConfig();
}

let succeeded = 0;
let failed = 0;
let bytesRemoved = 0;
let reviewMoved = 0;

// Connect to MongoDB
await mongoose.connect(process.env.MONGO_URI);

console.log('MongoDB connected successfully.');

try {

    const filter = {
        data: {
            $type: 'binData'
        }
    };

    const reviewFilter = {
        photos: /^data:image\//
    };

    const [images, reviews] = await Promise.all([
        Media.countDocuments(filter),
        Review.countDocuments(reviewFilter)
    ]);

    console.log(
        `Legacy media records: ${images}; reviews with embedded photos: ${reviews}.`
    );

    if (apply) {

        console.log('Starting Cloudinary migration...');

        let processed = 0;

        // Migrate existing media records
        for await (
            const item of Media.find(filter)
                .select('+data')
                .cursor({ batchSize: 1 })
        ) {

            processed++;

            try {

                const data = Buffer.from(item.data);

                // Upload to Cloudinary
                const cloud = await uploadCloud(
                    data,
                    item.mime,
                    cloudMediaId(item._id, data),
                    {
                        privateAsset: Boolean(item.owner)
                    }
                );

                // Download ORIGINAL file instead of CDN version
                const downloaded = await cloudBytes(
                    cloud,
                    {
                        original: true
                    }
                );

                // Verify uploaded file
                if (digest(downloaded) !== digest(data)) {

                    console.error(
                        `Original size: ${data.length} bytes`
                    );

                    console.error(
                        `Cloudinary size: ${downloaded.length} bytes`
                    );

                    console.error(
                        `Cloudinary format: ${cloud.format}`
                    );

                    throw Error(
                        'Downloaded copy differs; keeping original.'
                    );
                }

                // Update existing MongoDB record
                // Remove binary data only after verification
                const result = await Media.updateOne(
                    {
                        _id: item._id,
                        updatedAt: item.updatedAt,
                        data: {
                            $type: 'binData'
                        }
                    },
                    {
                        $set: {
                            cloud,
                            bytes: data.length
                        },

                        $unset: {
                            data: 1
                        }
                    }
                );

                if (result.modifiedCount !== 1) {
                    throw Error(
                        'Record changed; rerun migration.'
                    );
                }

                succeeded++;

                bytesRemoved += data.length;

                console.log(
                    `[${processed}/${images}] Migrated media ${item._id}`
                );

            } catch (e) {

                failed++;

                console.error(
                    `[${processed}/${images}] Media ${item._id}: ${e.message}`
                );
            }
        }

        // Migrate embedded review photos
        for await (
            const row of Review.find(reviewFilter)
                .cursor({ batchSize: 1 })
        ) {

            try {

                const prior = [...row.photos];

                const photos = [];

                for (const value of prior) {

                    if (value.startsWith('data:image/')) {

                        photos.push(
                            await saveReviewPhoto(
                                decodeReviewPhoto(value),
                                row.user,
                                row.product,
                                {
                                    verify: true
                                }
                            )
                        );

                    } else {

                        photos.push(value);
                    }
                }

                const result = await Review.updateOne(
                    {
                        _id: row._id,
                        updatedAt: row.updatedAt,
                        photos: prior
                    },
                    {
                        $set: {
                            photos
                        }
                    }
                );

                if (result.modifiedCount !== 1) {
                    throw Error(
                        'Review changed; rerun migration.'
                    );
                }

                reviewMoved++;

                bytesRemoved += prior
                    .filter(value =>
                        value.startsWith('data:image/')
                    )
                    .reduce(
                        (sum, value) =>
                            sum + Buffer.byteLength(value),
                        0
                    );

                console.log(
                    `Migrated review ${row._id}`
                );

            } catch (e) {

                failed++;

                console.error(
                    `Review ${row._id}: ${e.message}`
                );
            }
        }

        // Check remaining legacy records
        const remaining =
            await Media.countDocuments(filter);

        const remainingReviews =
            await Review.countDocuments(reviewFilter);

        const removedMB = (
            bytesRemoved / (1024 * 1024)
        ).toFixed(2);

        // Final migration summary
        console.log('\n================================');
        console.log('CLOUDINARY MIGRATION SUMMARY');
        console.log('================================');

        console.log(
            `Successfully migrated: ${succeeded}`
        );

        console.log(
            `Reviews migrated: ${reviewMoved}`
        );

        console.log(
            `Failed migrations: ${failed}`
        );

        console.log(
            `Approx database data removed: ${removedMB} MB`
        );

        console.log(
            `Remaining media records: ${remaining}`
        );

        console.log(
            `Remaining review records: ${remainingReviews}`
        );

        console.log('================================');

        if (failed || remaining || remainingReviews) {

            console.log(
                'Some records could not be migrated. Original data is safe.'
            );

            process.exitCode = 1;

        } else {

            console.log(
                'All existing database media successfully migrated to Cloudinary!'
            );
        }
    }

} finally {

    await mongoose.disconnect();

    console.log('MongoDB disconnected.');
}
